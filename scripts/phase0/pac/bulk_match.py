"""Match B9 client names to FEC committees by CONNECTED_ORG_NM (committee master, cm26).

Usage: python3 -I bulk_match.py <cm.txt> <pub-b9-joins.json> <out.json>
ponytail: exact match after normalising; "near" = one normalised name contains the other. No fuzzy scoring.
"""
import json
import re
import sys
from collections import Counter

COLS = ["CMTE_ID", "CMTE_NM", "TRES_NM", "CMTE_ST1", "CMTE_ST2", "CMTE_CITY", "CMTE_ST", "CMTE_ZIP",
        "CMTE_DSGN", "CMTE_TP", "CMTE_PTY_AFFILIATION", "CMTE_FILING_FREQ", "ORG_TP", "CONNECTED_ORG_NM", "CAND_ID"]
SUFFIX = {"INC", "INCORPORATED", "LLC", "LLP", "LP", "CORP", "CORPORATION", "CO", "COMPANY", "LTD", "PBC", "PLC"}
TAILS = ["AND VARIOUS SUBSIDIARIES", "AND ITS SUBSIDIARIES", "AND SUBSIDIARIES", "AND AFFILIATES", "AND ITS AFFILIATES"]
WORDS = {"ASSN": "ASSOCIATION", "ASSOC": "ASSOCIATION", "INTL": "INTERNATIONAL", "NATL": "NATIONAL"}
EMPTY = {"", "NONE", "N/A", "NA"}


def norm(s):
    s = (s or "").upper().replace("&", " AND ")
    s = s.replace("UNITED STATES OF AMERICA", "USA").replace("U.S.A.", "USA").replace("U.S.", "US")
    s = re.sub(r"[^A-Z0-9 ]", " ", s)
    toks = [WORDS.get(t, t) for t in s.split()]
    s = " ".join(toks)
    for t in TAILS:
        if s.endswith(" " + t):
            s = s[: -len(t) - 1]
    toks = s.split()
    if toks and toks[0] == "THE":
        toks = toks[1:]
    while toks and toks[-1] in SUFFIX:
        toks = toks[:-1]
    return " ".join(toks)


def aliases(name):
    """Full name, name without parentheses, the parenthesised abbreviation, and both sides of DBA / OBO."""
    out = {name}
    paren = re.findall(r"\(([^)]+)\)", name)
    bare = re.sub(r"\([^)]*\)", " ", name)
    out.add(bare)
    out.update(re.sub(r"^\s*(FKA|F/K/A|AKA|FORMERLY KNOWN AS)\s+", "", x, flags=re.I) for x in paren)
    for sep in [" DBA ", " - DBA ", " OBO ", " D/B/A "]:
        if sep in bare.upper():
            out.update(re.split(re.escape(sep), bare, flags=re.I))
    return {n for n in (norm(a) for a in out) if len(n) >= 3}


def load(path):
    rows = []
    with open(path, encoding="latin-1") as f:
        for line in f:
            parts = line.rstrip("\n").split("|")
            rows.append(dict(zip(COLS, parts)))
    return rows


def main(cm_path, joins_path, out_path):
    cm = load(cm_path)
    filled = [r for r in cm if r["CONNECTED_ORG_NM"].strip().upper() not in EMPTY]
    stats = {
        "committees": len(cm),
        "connected_org_filled": len(filled),
        "connected_org_NONE": sum(r["CONNECTED_ORG_NM"].strip().upper() == "NONE" for r in cm),
        "connected_org_blank": sum(r["CONNECTED_ORG_NM"].strip() == "" for r in cm),
        "by_type_filled": dict(Counter(r["CMTE_TP"] for r in filled)),
        "by_type_all": dict(Counter(r["CMTE_TP"] for r in cm)),
        "QN_with_org_tp": sum(r["CMTE_TP"] in "QN" and r["ORG_TP"] != "" for r in cm),
    }
    sep = [r for r in cm if r["CMTE_TP"] in "QN" and r["ORG_TP"] != ""]
    stats["QN_with_org_tp_and_connected"] = sum(r["CONNECTED_ORG_NM"].strip().upper() not in EMPTY for r in sep)
    by_org = {}
    for r in filled:
        for key in aliases(r["CONNECTED_ORG_NM"]):  # connected org may carry "(AAJ)" too
            by_org.setdefault(key, []).append(r)

    joins = json.load(open(joins_path))
    names = [(j["client"], j["client_ids"], j["status"], [p["id"] for p in j["plausible"]]) for j in joins]
    names.append(("ASCAP", [], "added: abbreviation", []))
    results = []
    for client, ids, b9_status, b9_ids in names:
        al = aliases(client)
        exact = {r["CMTE_ID"]: r for a in al for r in by_org.get(a, [])}
        near = {}
        if not exact:
            for key, rs in by_org.items():
                if any(len(a) >= 5 and (re.search(r"\b" + re.escape(a) + r"\b", key) or re.search(r"\b" + re.escape(key) + r"\b", a)) for a in al) and len(key) >= 5:
                    for r in rs:
                        near[r["CMTE_ID"]] = r
        pick = lambda r: {k: r[k] for k in ["CMTE_ID", "CMTE_NM", "CMTE_TP", "CMTE_DSGN", "ORG_TP", "CONNECTED_ORG_NM"]}
        results.append({
            "client": client, "client_ids": ids, "aliases": sorted(al), "b9_status": b9_status, "b9_ids": b9_ids,
            "exact": [pick(r) for r in exact.values()], "near": [pick(r) for r in list(near.values())[:12]],
            "near_total": len(near),
        })
    # The four known wrong B9 single matches and the ASCAP collision, as rows.
    check = ["C00761528", "C00796821", "C00424788", "C00228296"]
    extra = {r["CMTE_ID"]: r for r in cm if r["CMTE_ID"] in check or re.search(r"TENNESSEE CHAMBER|SINCLAIR", r["CMTE_NM"])}
    json.dump({"stats": stats, "results": results, "known_wrong_rows": list(extra.values())}, open(out_path, "w"), indent=1)
    print(json.dumps(stats))
    print(Counter(("one" if len(r["exact"]) == 1 else "many" if r["exact"] else "near-only" if r["near"] else "none") for r in results))


if __name__ == "__main__":
    main(*sys.argv[1:4])
