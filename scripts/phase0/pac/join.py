"""Join the two filed sources per client: FEC CONNECTED_ORG_NM (bulk) and the client's own LD-203 `pacs`.

Usage: python3 -I join.py <cm.txt> <bulk-match.json> <lda.json> <fec.json> <out.json>
"""
import json
import sys
from collections import Counter

from bulk_match import SUFFIX, aliases, load


def pac_keys(name: str) -> set[str]:
    """Committee-name keys: "POLITICAL ACTION COMMITTEE" == "PAC", and company suffixes dropped anywhere in the name."""
    out = set()
    for a in aliases(name):
        a = a.replace("POLITICAL ACTION COMMITTEE", "PAC")
        out.add(" ".join(t for t in a.split() if t not in SUFFIX))
    return {k for k in out if len(k) >= 6}


def committee_index(cm: list[dict]) -> dict[str, list[dict]]:
    idx: dict[str, list[dict]] = {}
    for r in cm:
        for key in pac_keys(r["CMTE_NM"]):
            idx.setdefault(key, []).append(r)
    return idx


def pacs_to_committees(pacs: list[str], idx: dict) -> list[dict]:
    """Each filed PAC name -> FEC committees whose name (or its parenthesised abbreviation) is equal after normalising."""
    out = []
    for p in pacs:
        hits = {r["CMTE_ID"]: r for a in pac_keys(p) for r in idx.get(a, [])}
        keep = [r for r in hits.values() if r["CMTE_TP"] in PAC_TYPES]
        out.append({"pac_name_filed": p, "fec": [{"id": r["CMTE_ID"], "name": r["CMTE_NM"], "connected": r["CONNECTED_ORG_NM"],
                                                   "type": r["CMTE_TP"], "dsgn": r["CMTE_DSGN"]} for r in keep],
                    "dropped_not_pac_type": [(r["CMTE_ID"], r["CMTE_NM"], r["CMTE_TP"]) for r in hits.values() if r["CMTE_TP"] not in PAC_TYPES]})
    return out


PAC_TYPES = {"Q", "N", "O", "V", "W"}  # PACs incl. super PACs and hybrids; drops candidate, electioneering and independent-expenditure filers


def classify(a_ids: set, b_ids: set, b_named: bool, inhouse: bool) -> str:
    if a_ids and b_ids:
        return "both agree" if a_ids & b_ids else "conflict"
    if len(a_ids) == 1:
        return "connected org only"
    if len(a_ids) > 1:
        return "connected org, several"
    if b_ids:
        return "LD-203 only"
    if b_named:
        return "LD-203 names a PAC, no FEC committee matched"
    return "nothing: own LD-203 lists no PAC" if inhouse else "nothing: not an in-house filer"


def main(cm_path: str, bulk_path: str, lda_path: str, fec_path: str, out_path: str) -> None:
    cm = load(cm_path)
    idx = committee_index(cm)
    bulk = {r["client"]: r for r in json.load(open(bulk_path))["results"]}
    lda = json.load(open(lda_path))
    api = json.load(open(fec_path))["api"]
    api.update(json.load(open(fec_path.replace("fec.json", "fec2.json")))["api"])
    cmt = {r["CMTE_ID"]: r for r in cm}
    rows = []
    for r in lda["results"]:
        client = r["client"]
        cnorm = aliases(client)
        own = r["own_inhouse"]
        cnorm = cnorm | {a for o in own for a in aliases(o["registrant"])}  # in-house: the registrant is the client
        # by-name in-house registrations count only when the registrant's name normalises to the client's (a name step, labelled).
        byname = [c for c in r["byName_inhouse"] if aliases(c["registrant"]) & cnorm and c["registrant_id"] not in {o["registrant_id"] for o in own}]
        reports, pacs = [], []
        for src, cs in (("own record", own), ("registrant found by name", byname)):
            for c in cs:
                for x in lda["lda203"].get(str(c["registrant_id"]), []):
                    if "filing_uuid" in x:
                        reports.append({"via": src, "registrant_id": c["registrant_id"], **x})
                        pacs += [(src, p) for p in (x["pacs"] or [])]
        uniq = sorted({p for _, p in pacs}, key=str.upper)
        b = pacs_to_committees(uniq, idx)
        b_ids = {f["id"] for x in b for f in x["fec"]}
        a = [x for x in bulk[client]["exact"] if x["CMTE_TP"] in PAC_TYPES]
        a_ids = {x["CMTE_ID"] for x in a}
        # API connected org on any committee already in view (name-search picks, LD-203 hits, bulk near): the bulk file leaves some blank.
        in_view = set(bulk[client]["b9_ids"]) | b_ids | {x["CMTE_ID"] for x in bulk[client]["near"]}
        api_conf = sorted(i for i in in_view - a_ids if aliases(api.get(i, {}).get("affiliated_committee_name") or "") & cnorm
                          and cmt.get(i, {}).get("CMTE_TP") in PAC_TYPES)
        a_ids |= set(api_conf)
        rows.append({
            "client": client, "client_ids": [o["id"] for o in r["own"]],
            "own_self_select": [o.get("self_select") for o in r["own"]],
            "inhouse_via": sorted({s for s, _ in pacs} | ({"own record"} if own else set()) | ({"registrant found by name"} if byname else set())),
            "inhouse_registrants": [(c["registrant_id"], c["registrant"]) for c in own + byname],
            "ld203_reports": len(reports), "ld203_uuid_sample": [x["filing_uuid"] for x in reports[:3]],
            "pacs_filed": uniq, "pacs_to_fec": b,
            "connected_org_exact": [(x["CMTE_ID"], x["CMTE_NM"], x["CONNECTED_ORG_NM"]) for x in a],
            "connected_org_near": [(x["CMTE_ID"], x["CMTE_NM"], x["CONNECTED_ORG_NM"]) for x in bulk[client]["near"]],
            "connected_org_api_only": [(i, api[i]["name"], api[i]["affiliated_committee_name"]) for i in api_conf],
            "outcome": classify(a_ids, b_ids, bool(uniq), bool(own or byname)),
            "b9_status": bulk[client]["b9_status"], "b9_ids": bulk[client]["b9_ids"],
            "api_affiliated": {i: api.get(i, {}).get("affiliated_committee_name") for i in a_ids | b_ids | set(bulk[client]["b9_ids"][:1])},
        })
    # API vs bulk agreement on the connected-organization field.
    cmd = {r["CMTE_ID"]: r["CONNECTED_ORG_NM"] for r in cm}
    cmp = Counter()
    diffs = []
    for i, v in api.items():
        bulk_v = (cmd.get(i) or "").strip()
        api_v = (v.get("affiliated_committee_name") or "").strip()
        same = bulk_v.upper() == api_v.upper()
        cmp["same" if same else "differ"] += 1
        if not same:
            diffs.append((i, bulk_v, api_v))
    json.dump({"rows": rows, "api_vs_bulk": dict(cmp), "api_vs_bulk_diffs": diffs}, open(out_path, "w"), indent=1)
    print(Counter(x["outcome"] for x in rows))
    print("api vs bulk:", dict(cmp), diffs[:8])


if __name__ == "__main__":
    main(*sys.argv[1:6])
