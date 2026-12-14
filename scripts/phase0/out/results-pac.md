# Results: linking a lobbying client to its PAC from filed records

Date run: 2026-12-14. Scripts: `scripts/phase0/pac/` (`probe.mjs`, `bulk_match.py`, `fetch.mjs`, `fetch2.mjs`, `join.py`). Saved responses: `scripts/phase0/pac/out/` (`lda.json`, `fec.json`, `fec2.json`, `bulk-match.json`, `joined.json`, `calls.json`). Downloads (untrusted, not in the repo): `/private/tmp/claude-502/s/303447057403/scratchpad/pac/data/`.

**The question.** Phase 0 joined lobbying clients to company PACs by searching names (B2, B9, B10). Do filed records give a stronger link, and how much of B9's problem do they fix?

**Short answer.** Yes, for about half the names. Two filed records, made by two different parties, often name the same PAC: the PAC's own FEC registration (Form 1) names its *connected organization*, and an in-house lobbying filer's own LD-203 names the PACs it controls. For 18 of the 59 names they agree on one FEC committee. Neither record carries a shared identifier, though. Each link still ends in comparing two names, so this is "confirmed by filings", not "joined on an ID".

---

## 1. The sources

### 1a. FEC committee master file (`cm26.zip`, the 2025–2026 cycle)

- **Why the first try failed.** `curl https://www.fec.gov/files/bulk-downloads/2026/cm26.zip` returns **HTTP 302**, a 138-byte nginx "302 Found" HTML page. The file itself sits at `https://cg-519a459a-0ea3-42c2-b7bc-fa1143481f74.s3-us-gov-west-1.amazonaws.com/bulk-downloads/2026/cm26.zip`. Without `-L`, curl saves the redirect page. With `curl -L`, the same fec.gov URL is correct: 200, `application/zip`, 886,755 bytes, 3.47 s.
- **Contents.** `cm.txt`, pipe-separated, 21,199 committees, no header row. The header is a separate file: `https://www.fec.gov/files/bulk-downloads/data_dictionaries/cm_header_file.csv`, which gives `CMTE_ID, CMTE_NM, TRES_NM, CMTE_ST1, CMTE_ST2, CMTE_CITY, CMTE_ST, CMTE_ZIP, CMTE_DSGN, CMTE_TP, CMTE_PTY_AFFILIATION, CMTE_FILING_FREQ, ORG_TP, CONNECTED_ORG_NM, CAND_ID`.
- **FEC's own description** (`https://www.fec.gov/campaign-finance-data/committee-master-file-description/`): `CONNECTED_ORG_NM` is the "Connected organization's name". `CMTE_DSGN` B = "Lobbyist/Registrant PAC", D = leadership PAC, U = unauthorized. `ORG_TP` C = corporation, L = labor, M = membership, T = trade association, V = cooperative, W = corporation without capital stock.
- **How full it is.** Of 21,199 committees, 4,080 have a connected organization filled in, 8,688 say "NONE" and 8,431 are blank. Of the 3,173 PACs (type Q or N) with an interest-group category set, 2,116 name a connected organization.
- **It is not complete.** See 1b: the API has the value for 44 committees where the bulk file is blank. Verizon's and Amazon's PACs, for example, are blank in the bulk file.

### 1b. OpenFEC API committee fields (spec: `scripts/phase0/out/rep-fec-swagger.json`)

- `affiliated_committee_name` is described in the spec as "Affiliated committee or connected organization". It appears on `/committees/`, `/committee/{id}/`, `/committee/{id}/history/` and the `Form1` record.
- `designation` uses the same codes as the bulk file (B = lobbyist/registrant PAC). `organization_type` gives C/L/M/T/V/W, plus H (host committee) and I (inaugural committee). `lobbyist_registrant_pac` is "Indicates if the committee is a lobbyist registrant PAC"; Microsoft, Meta, Verizon, Amazon and ASCAPAC all return `"E"`. The spec does not define `E`, and I have not interpreted it. `sponsor_candidate_ids` applies to leadership PACs.
- **No endpoint searches by connected organization.** `/committees/` takes `q`, `committee_id`, `designation`, `organization_type`, `committee_type`, `sponsor_candidate_id` and others, but nothing for the connected organization. You can read it only after you have a committee ID, which means after a name search or an LD-203 lead.
- **API compared with bulk.** On 223 committees the two agree for 157 and differ for 66. The 66 split as: 44 blank in bulk with text in the API, 16 blank in bulk with "NONE" in the API, 4 text in bulk with "NONE" in the API, and 2 different text (BSA: bulk "BSA BUSINESS SOFTWARE ALLIANCE, INC.", API "BUSINESS SOFTWARE ALLIANCE"). My guess is that the API reflects the latest Form 1. I have not verified that.
- **The field does not always name the sponsor.** Sometimes it names an affiliated committee instead. Sony Music Entertainment Employee Action Fund (C00680561) returns "SONY PICTURES ENTERTAINMENT, INC. PAC". AFL-CIO COPE (C00003806) returns "NORTH AMERICA'S BUILDING TRADES UNIONS POLITICAL EDUCATIONAL FUND".
- **Form 1 itself.** `/efile/form1/?committee_id=…` returned **0 rows** for all 7 committees I tried (Microsoft, Meta, Verizon, Amazon, CCIA, ASCAP fund, ASCAPAC). `/filings/?committee_id=…&form_type=F1` does list every Form 1 with a PDF link: Microsoft 23 (latest 2026-03-23, `https://docquery.fec.gov/pdf/491/202603239856783491/202603239856783491.pdf`), Verizon 35 (latest 2026-01-22), Amazon 23, Meta 15, ASCAPAC 12, ASCAP fund 8 (latest 2024-01-25), CCIA 5. **I did not open the PDFs**, so I have not checked the connected-organization line on the form against the API value.

### 1c. lda.gov LD-203 `pacs` (spec: `scripts/phase0/out/lda-openapi.yaml`, line 8944)

- `pacs` is an array of plain strings, the PAC names as the filer typed them. lda.gov carries no FEC committee ID anywhere in its spec.
- **What the field means.** The House guidance, "Lobbying Disclosure Act Guidance", last revised 2025-02-28, p. 21 (`https://lobbyingdisclosure.house.gov/ldaguidance.pdf`), says the LD-203 discloses contributions by the filer "and for any political committee the filer establishes or controls" (2 U.S.C. § 1604(d)). So a listed name is the filer's own filed statement that it controls that PAC.
- **Whose PAC it names.** For a company that lobbies for itself (an in-house filer: the client record has `client_self_select: true`, and registrant and client are the same organization), the list names the company's own PACs. For an outside firm, it names the firm's PACs, not the client's. B2 already found this for contribution items.
- **Filter used:** `contributions/?registrant_id=<id>&filing_year=<2025|2026>&lobbyist_exclude=true`. `lobbyist_exclude` keeps only the organization's own reports. Each in-house filer had 3 reports: 2025 mid-year, 2025 year-end, and 2026 mid-year (the 2026 year-end is not due yet). None was cut short and none failed.
- **How often it is filled.** 45 of the 59 rows reach an in-house filer's reports (42 distinct registrants). In 28 rows the filer lists one or more PACs; in 17 it lists none (see §2).

### 1d. OpenSecrets (not a filed record, so it can never draw a solid line)

- From its own page, `https://www.opensecrets.org/open-data/api`: "As of April 15, 2025, our API offerings have been discontinued." Custom data goes through `commercial@opensecrets.org`.
- Licence, from the same page's footer: "Except for the Revolving Door section, content on this site is licensed under a Creative Commons Attribution-Noncommercial-Share Alike 3.0 United States License".
- `https://www.opensecrets.org/open-data/bulk-data` returned **403** to my request, so I have **not checked** its bulk-data status.

---

## 2. What it proved on the 58 B9 names plus ASCAP

**Method.**

- **Names.** The 58 client names come from `out/pub-b9-joins.json`, plus "ASCAP" by itself, for 59 rows. Note that ASCAP is already in the 58 twice: under its full name, and as "CAPITOL DOME ADVOCACY OBO AMERICAN SOCIETY OF COMPOSERS…". RIAA, Google Client Services and Verizon also appear twice, so the 59 rows are 54 distinct organizations.
- **Name normalizing.** Uppercase; "&" becomes AND; punctuation removed; a leading THE, trailing INC, LLC, CORP and similar, and "AND ITS/VARIOUS SUBSIDIARIES" are all dropped. Names in parentheses, and after FKA or DBA, count as other names. For PAC names, "POLITICAL ACTION COMMITTEE" equals "PAC".
- **Connected-org match.** A PAC's connected organization (bulk, or API where bulk is blank) must equal the client's name after normalizing. For in-house filers, the registrant's own registered name also counts.
- **LD-203 match.** A filed PAC name must equal an FEC committee name after normalizing, and that committee must be a PAC type (Q, N, O, V or W). The type filter drops candidate, party, electioneering and independent-expenditure filers (§4).
- **In-house filers.** Found from the client's own lda.gov record ("own record"). If that failed, I searched lda.gov client records by name ("found by name"), and accepted a hit only if its registrant's name normalized to the client's.

| Outcome | Rows (of 59) | Of the 58 B9 names | Distinct orgs |
|---|---|---|---|
| **Both agree** on one committee (connected org and own LD-203) | 18 | 18 | 16 |
| … of which the in-house filer came from its own record | 16 | 16 | 14 |
| … of which the in-house filer came from a name search | 2 | 2 | 2 |
| LD-203 only: the connected org is "NONE", blank or another name | 9 | 9 | 8 |
| Connected org only (not an in-house filer) | 2 | 2 | 2 |
| LD-203 names a PAC that matches no 2026 FEC committee name | 1 | 1 | 1 |
| Conflict (the two sources name different committees) | **0** | 0 | 0 |
| Nothing: the in-house filer's own LD-203 lists no PAC | 17 | 17 | 17 |
| Nothing: not an in-house filer, and no connected-org match | 12 | 11 | 10 |

- **At least one filed source points to one committee:** 29 of 59 rows (27 distinct orgs). In none of them did the two sources point to different committees.
- **Single-source rows, and why.**
  - LD-203 only: AIPLA (API connected org null), Google Client Services ×2 (connected org "GOOGLE LLC", the parent), BMI (connected "NONE"), Disney Worldwide Services (connected "TWDC ENTERPRISES 18 CORP."), CCIA (connected "NONE"), Sony Music (connected org names Sony Pictures' PAC), ACLU (connected "NONE"), AFL-CIO (connected org names another fund).
  - Connected org only: American Association of Independent Music (API) and NFLPA. Neither is an in-house filer.
- **Against B9's statuses.**
  - 22 "single name match (unconfirmed)": all **22 are backed** by at least one filed source. Each one is the committee B9 picked.
  - 15 "ambiguous": **5 resolve to one committee.** AIPLA → C00156935, BMI → C00653188, Recording Academy → C00607861, AMA → C00000422, AFL-CIO → C00003806. The other 10 have no filed evidence.
  - 19 "none found": **1 now has a committee.** TNC (US) Holdings → C00521328 (Nielsen PAC). Paramount Skydance is a second if you accept the FEC's name history (example 5). The other 17 have none, and 13 of those are in-house filers whose own LD-203 lists no PAC.
  - 2 "single match, wrong organization": both are confirmed wrong (below), and ACLU's actual PAC is named.

**What still needs a person (of the 58 B9 names):**

- 9 single-source links (one filing, then a name comparison).
- 2 links where the in-house filer was found by a name search.
- 10 ambiguous names with no filed evidence.
- 11 names that are not in-house filers and have no connected-org match. ASCAP is one of them.

**Is "lists no PAC" proof the company has none?** No. 17 in-house filers list no PAC on three reports in a row: IBM, Pinterest, EFF, FIRE, ByteDance, Spotify, Adobe, SAG-AFTRA, Opera America and others. It is the filer's own filed statement. But it is not proof, and I have not tested it against the FEC beyond this: none of the 17 has a connected-org match in the bulk file.

---

## 3. Re-check of the four known wrong matches and the ASCAP collision

| B9 name-search pick | What the PAC's own FEC record says | What the client's own LD-203 says | Verdict |
|---|---|---|---|
| EFF → OREGON FRONTIER PAC (C00761528) | Type N, designation D (leadership PAC); connected "BENTZ" (bulk and API) | EFF (registrant 401106664, in-house) lists **no PAC** on 3 reports, e.g. `59b4c8bb-11ce-4d90-85fa-e2fd943af740` (2026 mid-year) | Rejected by both |
| ACLU → CIVIL & ENVIRONMENTAL CONSULTANTS, INC. - PAC (C00796821) | API connected "CIVIL & ENVIRONMENTAL CONSULTANTS, INC." (bulk blank) | ACLU (registrant 1901, in-house) lists "ACLU Voter Education Fund", `2262ec57-da7a-4525-a5f7-a50e259e9d88`. That is FEC C00872655, type O (super PAC), connected "NONE" | Rejected; the real fund is found by LD-203 only |
| TNC (US) Holdings → Tennessee Chamber PAC (C00958694, earlier pass) | Connected "TENNESSEE CHAMBER OF COMMERCE AND INDUSTRY" | TNC lists the Nielsen PAC (example 2) | Rejected; the real PAC is confirmed by both |
| BMI → Sinclair Broadcast Group PAC (C00562660, earlier pass) | Connected "SINCLAIR BROADCAST GROUP" | BMI lists "BMI Political Action Committee (BMI PAC)" (example 3) | Rejected; the real PAC is found by LD-203 only |
| ASCAP → ASCAPAC (C00424788) | Name "AMBULATORY SURGERY CENTER ASSOCIATION PAC (ASCAPAC)"; API connected "AMBULATORY SURGERY CENTER ASSOCIATION" (bulk blank) | ASCAP is not an in-house filer (example 4) | Rejected by the connected org. ASCAP's own fund stays name-only |

All five wrong joins are rejected by a filed field.

---

## 4. Worked examples (rows copied from saved responses)

**Example 1: Microsoft, both sources agree.**

- lda.gov client 132779 "MICROSOFT CORPORATION", `client_self_select: true`, registrant 25204 "MICROSOFT CORPORATION".
- LD-203 reports `2b9a30d6-b087-4bb6-b45f-4cde199697dd` (2025 mid-year, posted 2025-07-30), `be0d7968-7e86-412c-b3dd-f86e91dc2695` (2025 year-end) and `292c4e39-7b4b-417f-9fbf-f942bb8b36ae` (2026 mid-year, posted 2026-07-30). Each has `pacs: ["Microsoft Corporation Stakeholders Voluntary PAC - MSVPAC"]` (the first in capitals).
- FEC C00227546 "MICROSOFT CORPORATION STAKEHOLDERS VOLUNTARY PAC - MSVPAC": type Q, designation B, organization C. Connected organization "MICROSOFT CORPORATION" in both bulk and API.
- Latest Form 1: 2026-03-23, `https://docquery.fec.gov/pdf/491/202603239856783491/202603239856783491.pdf`.

**Example 2: TNC (US) Holdings and the Nielsen PAC. Two filings agree where the name search found nothing.**

- lda.gov client 177668 "TNC (US) HOLDINGS INC", in-house, registrant 290718 "TNC (US) HOLDINGS, INC.".
- LD-203 `0f9f443b-79ec-45f3-bce7-80f9b70d6828` (2026 mid-year) and the two 2025 reports each list `"The Nielsen Company (US), LLC Federal Political Action Committee (Nielsen PAC)"`.
- FEC C00521328 "THE NIELSEN COMPANY (US), LLC FEDERAL POLITICAL ACTION COMMITTEE (NIELSEN PAC)": Q, B, C. API connected organization **"TNC (US) HOLDINGS, INC."**; the bulk file is blank.
- B9's final pass found nothing, and an earlier pass matched the Tennessee Chamber PAC.

**Example 3: BMI, the LD-203 alone resolves an ambiguous name.**

- lda.gov client 109643, in-house, registrant 7086 "BROADCAST MUSIC, INC.".
- LD-203 `c82ad7e1-5b40-4510-8009-83f6ea1e14d3`, `cc295116-3af8-424e-8ab8-933753404281` and `0fe764c8-b8b6-4a3f-8fb0-91d16222ba34` list `"BMI Political Action Committee (BMI PAC)"`.
- FEC C00653188 "BMI POLITICAL ACTION COMMITTEE (BMI PAC)": type Q, designation U, connected **"NONE"** in both bulk and API.
- So only BMI's own filing ties it. The FEC side declares no sponsor.
- B9 listed 3+ unrelated music PACs as ambiguous, and an earlier pass matched Sinclair.

**Example 4: ASCAP, no filed link at all.**

- All of ASCAP's lda.gov client records belong to outside firms: client 192569 is under THORN RUN PARTNERS, `client_self_select: null`. The name searches (`client_name=AMERICAN SOCIETY OF COMPOSERS AUTHORS AND PUBLISHERS`, 7 records, and `client_name=ASCAP`, 5 records) found no in-house record. B10 had already found "No in-house registration".
- ASCAP's fund, C00228296 "THE ASCAP LEGISLATIVE FUND FOR THE ARTS", has connected organization **"NONE"** in bulk, in the API and on the committee detail, with designation U and organization type null.
- The collision, C00424788 ASCAPAC, declares "AMBULATORY SURGERY CENTER ASSOCIATION". So filed records reject the wrong PAC, but nothing filed ties ASCAP to its own. It stays a name-only near match for a person to confirm.

**Example 5: Paramount Skydance, a renamed PAC.**

- lda.gov client 40032, in-house, registrant "PARAMOUNT SKYDANCE CORPORATION".
- LD-203 `c5932fc8-02ba-4be5-bb1d-384bbf28caf9` (2025 mid-year) and `35b57b1a-ab32-49ed-9962-f446649bf723` (2026 mid-year) list "Paramount Global PAC". The 2025 year-end report `55972b3a-1ec0-4bf9-b0c1-2620bad8b92b` lists "Paramount Global Political Action Committee".
- No 2026 committee has that name.
- `/committee/C00167759/history/` shows the 2026 cycle "SKYDANCE CORPORATION POLITICAL ACTION COMMITTEE (SKYCORP PAC)", connected "SKYDANCE CORPORATION". For 2024 and 2022 it shows "PARAMOUNT GLOBAL POLITICAL ACTION COMMITTEE", connected "PARAMOUNT GLOBAL", and before that ViacomCBS and Viacom International.
- The filings tie through the FEC's own name history. My script does not do that step, so this row counts as "no match" above.

**Example 6: a name match that the committee type rejects (AAJ).**

- AAJ's LD-203 (`bcdf4fec-03ed-4dcd-8b0d-a4f15725107d`) lists "American Association for Justice Political Action Committee". By name, that matches two FEC committees.
- The first is C00024521: type Q, B, M, connected "AMERICAN ASSOCIATION FOR JUSTICE (AAJ)".
- The second is C00965103 "AMERICAN ASSOCIATION FOR JUSTICE POLITICAL ACTION COMMITTEE": committee type **P** and designation P, which is a presidential candidate's principal committee. Its affiliated committee is given as "…(AAJ PAC)".
- An exact PAC-name match alone would have joined the wrong one. The type filter and the connected organization each reject it.
- The US Chamber is similar. Its LD-203 lists "U.S. Chamber of Commerce" next to "U.S. Chamber PAC". The first matches C30001101 (type E) and C90013145 (type I), the Chamber's own non-PAC filer IDs, which were dropped.

---

## 5. Failures, gaps and what I did not check

- **Source failures.** None in the final runs: 227 lda.gov calls and 47 OpenFEC calls, every status checked, no 4xx or 5xx. `/efile/form1/` answered 200 but returned 0 rows for all 7 committees. That is "no records found" on that endpoint, not a failure.
- **The bulk file has gaps.** It is blank for some large PACs (Verizon C00186288, Amazon C00360354, Nielsen C00521328, ASCAPAC C00424788) where the API has a value. Searching on the bulk file alone undercounts.
- **The API cannot search by connected organization.** Finding candidates still needs a name search, or an LD-203 lead.
- **The connected-org field sometimes names an affiliated committee, not the sponsor** (Sony Music, AFL-CIO COPE).
- **Every link still compares two names.** Connected org to client name, or filed PAC name to FEC committee name. No source carries the other's identifier. The comparisons are exact after normalizing, not fuzzy, but they are still names.
- **Subsidiaries.** Google Client Services and Disney Worldwide Services lobby; Google LLC and TWDC Enterprises 18 Corp. sponsor the PACs. Only the LD-203 ties these.
- **Not checked:**
  - I did not open the Form 1 PDFs.
  - I did not check committee history for names other than Skydance.
  - I did not check the meaning of `lobbyist_registrant_pac: "E"`.
  - I did not check leadership PACs or joint fundraising committees.
  - The "found by name" in-house search reads only the first 25 lda.gov client records per name. 10 rows (8 organizations) returned more than 25: Microsoft 113, Verizon 79 (×2), AMA 62, AFL-CIO 56, NAB 48, Meta 33, ACLU 28, Google Client Services 26 (×2). All 10 rows still reached an in-house filing (Google and Verizon's second rows through the name search). Names under 25 records were read in full, but an in-house record filed under a different name would be missed.
  - The OpenSecrets bulk-data page (403).
  - Whether an empty `pacs` list ever hides an existing PAC.
  - Years before 2025.
- **Calls and latency.**
  - lda.gov: 227 calls (probe 3, main run 224). The slowest took 942 ms, none over 3 s, paced at 520 ms. The main run took 3 min 18 s of wall time.
  - OpenFEC: 47 calls (44 + 3). The slowest took 774 ms. The committee lookups covered 229 committee IDs in groups of up to 10, 24 calls in all.
  - Bulk download: 887 KB in 3.47 s.

---

## 6. What this means (options, not decisions)

**Can the app suggest a PAC with filed evidence?** Yes, at three strengths:

1. **Two filings agree.**
   - The in-house client's own LD-203 names a PAC.
   - That name equals exactly one FEC PAC-type committee.
   - That committee's Form 1 connected organization equals the client's or registrant's name.
   - This held for 16 of the 58 B9 names from their own lda.gov record, and 2 more from a name-searched registration.
2. **One filing.** Either the LD-203 alone, or the connected org alone. This held for 11 of the 58.
3. **Name search only.** The existing near-match screen. This covers the other 29, including ASCAP.

In no case did the two filed sources disagree. Every known wrong join was rejected by a filed field.

**What still needs a person.** Anything at strength 2 or 3. Subsidiary-to-parent links. Renamed PACs. Clients that lobby only through outside firms (ASCAP, the players' associations, SESAC and others), where no filed record names their PAC.

**Rule 3 ("names never merge on a name match alone; only a shared identifier") and R14 ("joined only on a shared identifier or a confirmed filing").** None of these sources gives a shared identifier. The options:

- **Option A: count strength 1 as a "confirmed filing" under R14.** The app would show the link as solid, citing both filings (the LD-203 `filing_uuid` and the FEC Form 1 PDF). Cost: the link rests on two exact name comparisons made by the app, not on an ID. Rule 3's "shared identifier" wording would need to say that two filings agreeing counts.
- **Option B: treat all filed evidence as pre-filled suggestions on the near-match screen, ranked by strength, and keep a person's confirmation for every link.** Cost: about 18 extra clicks on a B9-sized set that the records already settle. But rule 3 and R14 hold exactly as written.
- **Option C: count strength 1 as confirmed only when the in-house filer came from the client's own lda.gov record** (16 of 58), and leave the 2 found by name search for a person. Cost: a third tier to explain in the UI.

**Practical points, whichever option is chosen:**

- Read the connected organization from the API (or bulk backfilled by the API), never from the bulk file alone.
- Filter to PAC committee types before any name match.
- Keep "own LD-203 lists no PAC" as a stated result ("filed no PAC"), separate from "no records found".
- OpenSecrets cannot be used for this. Its API ended on 2025-04-15, and its content is non-commercial licensed.
