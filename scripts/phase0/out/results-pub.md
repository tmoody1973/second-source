# Phase 0 results: agent `pub` (B6 to B12)

Run on December 14, 2026 against live lda.gov, OpenFEC, Congress.gov, GovInfo and the congress-legislators files. Scripts are `scripts/phase0/pub-*.mjs`; every row quoted below is in a file under `scripts/phase0/out/` (named in each section). Keys are removed from every URL (`api_key=<KEY>`; lda.gov uses an `Authorization: Token` header).

---

### B6: How did this bill move, and who was involved? (S. 1367, NO FAKES Act of 2025)
Date run: 2026-12-14
Requests:
- `https://api.congress.gov/v3/bill/119/s/1367?format=json&api_key=<KEY>`
- `.../bill/119/s/1367/actions?limit=250`, `/cosponsors?limit=250`, `/committees`, `/relatedbills`, `/titles`, `/text` (same key and format)
- For each related bill (S. 4591, H.R. 8915, H.R. 2794): the bill record, `/actions?limit=250`, `/cosponsors?limit=250`, `/committees`
- GovInfo: `POST https://api.govinfo.gov/search?api_key=<KEY>` with body `{"query":"collection:BILLS AND congress:119 AND \"NO FAKES\"","pageSize":25,"offsetMark":"*"}`

What came back (`out/pub-b6-s1367.json`):
- **Sponsor:** Sen. Coons, Christopher A. [D-DE] (C001088). Policy area: Commerce. 13 cosponsors, none withdrawn.
- **Committee:** Senate Judiciary (`ssju00`), "Referred To" 2025-04-09T15:53:52Z. Text: one version, "Introduced in Senate".
- **Dated timeline:**
  - 2025-04-09: S. 1367 introduced; "Read twice and referred to the Committee on the Judiciary." Original cosponsors Blackburn (R-TN), Klobuchar (D-MN), Tillis (R-NC).
  - 2025-04-09: H.R. 2794, NO FAKES Act of 2025, introduced by Rep. Salazar, Maria Elvira [R-FL-27]; referred to House Judiciary. 10 cosponsors.
  - 2025-05-14: Cassidy, Schiff, Hagerty, Durbin join S. 1367. 2025-06-03: Hirono, Moody. 2025-11-20: Slotkin, Lankford. 2026-04-14: Welch, Britt.
  - 2026-05-20: **S. 4591, NO FAKES Act of 2026**, introduced by Sen. Coons with 13 original cosponsors; referred to Judiciary. Same day, **H.R. 8915** introduced by Rep. Salazar; referred to House Judiciary (32 cosponsors, latest 2026-12-11).
  - 2026-06-18: "Committee on the Judiciary. Ordered to be reported with an amendment in the nature of a substitute favorably." (S. 4591)
  - 2026-06-24: "Reported by Senator Grassley with an amendment in the nature of a substitute. Without written report." Then "Placed on Senate Legislative Calendar under General Orders. Calendar No. 446." (S. 4591)
  - S. 1367's own latest action is still the 2025-04-09 referral.
- **House companion, and how it was found:** Congress.gov `/relatedbills` lists three bills, each marked only `{"type":"Related bill","identifiedBy":"CRS"}`. H.R. 2794 is the companion of S. 1367 by same title and same introduction date; H.R. 8915 is the companion of S. 4591 the same way. GovInfo's search returned the same five packages (`BILLS-119s1367is`, `BILLS-119hr2794ih`, `BILLS-119s4591is`, `BILLS-119s4591rs`, `BILLS-119hr8915ih`), so it confirms but adds nothing Congress.gov lacked.
- Latency: slowest 540 ms (the bill record). GovInfo search: one call, 200, 507 ms (faster than the 3.4 s seen earlier). No call over 3 s.
- Calls: 20 (19 Congress.gov, 1 GovInfo).
- Ambiguous name joins: 0. Every person carries a bioguide ID.
- Gaps: no Senate vote (neither Senate bill reached the floor, so there was no vote file to look up). No positions on the bill in any source. Congress.gov never says "identical bill" or "companion"; the pairing is inferred from title and date.

Result: pass
What it means for the design: the bill panel must follow `/relatedbills`. Here the bill people name (S. 1367) is stalled, and the one that moved is S. 4591, a new number. A timeline drawn from S. 1367 alone would show nothing after April 2025.
Change proposed to the PRD, if any: a bill node should show its related bills (successor and companion) as dashed links labelled "related bill (CRS)", and the timeline should merge their actions, each labelled with its bill number.

---

### B7: What does a lobbying report contain?
Date run: 2026-12-14
Requests:
- Filing chosen from the saved `out/ai-filings-2026-ordered.json`: `9c77e617-034a-4699-9be7-ad87582b6061`
- `https://lda.gov/api/v1/filings/9c77e617-034a-4699-9be7-ad87582b6061/` (live re-read; it matches the saved copy exactly)
- `https://lda.gov/filings/public/filing/9c77e617-034a-4699-9be7-ad87582b6061/print/`, HTTP **200**, 126 ms, title "LD-2 Disclosure Form"
- `https://api.congress.gov/v3/bill/118/hr/10550` and `/bill/119/hr/10550` (check on one bill number in the filing)

What came back (`out/pub-b7-filing.json`, `out/pub-b7-hr10550.json`):
- **Report:** 1st Quarter Report, 2026 (Jan 1 to Mar 31), posted 2026-04-20T17:58:07-04:00 by April Boyd.
- **Registrant:** SPOTIFY USA INC. (id 401103981), Washington, DC. **Client:** SPOTIFY USA INC. (id 200564). Registrant and client are the same company: an in-house filer.
- **Money:** expenses $530,000.00 (method "A"); income empty. It is one amount for the whole report, across all four issues.
- **Activities (4):**
  1. TRD Trade: "Digital trade; issues related to the United States-Mexico-Canada Agreement, including Canada's Online Streaming Act". Entities: House, Senate, USTR.
  2. CPT Copyright/Patent/Trademark: "...issues related to AI and content, including H.R.10550 - Preventing Abuse of Digital Replicas Act and S.1367 / H.R.2794 - NO FAKES Act of 2025". Entities: House, Senate.
  3. LBR Labor/Antitrust: "Issues related to competition in the technology sector; H.R.3209 - App Store Freedom Act; S.2153 - Open App Markets Act".
  4. CPI Computer Industry: "Issues related to artificial intelligence, algorithmic recommendation systems".
- **Lobbyists (the same two on every activity):** SCOTT WILSON (139700), no covered position. DOMINIQUE YELINSKI (153735), new on this report, covered position: "Legislative Correspondent, Rep. Bill Posey; Legislative Asst., Rep. Jodey Arrington; Legislative Dir., Rep. Jodey Arrington; Advisor, Sec. of Health and Human Services; Deputy Chief of Staff, Rep. Kevin Hern; Deputy Policy Dir., Rep. Steve Scalise".
- No foreign entities, affiliated organizations or conviction disclosures.
- **Bill-number trap:** H.R. 10550 in the 118th Congress is "Preventing Abuse of Digital Replicas Act" (introduced 2024-12-20). In the 119th it is "Nutrition Continuity for Military Families Act of 2026", introduced 2026-09-24, after this filing was posted. Filings never give the Congress number.
- Latency: slowest 2,084 ms (Congress.gov, 118th-Congress bill). No call over 3 s. Calls: 4.
- Ambiguous name joins: 0.
- Gaps: covered positions are free text with no dates or IDs, so a "career line" needs parsing; the expenses method is a bare code.

Result: pass
What it means for the design: the filing panel can be a straight read of one record, and its print URL works as the "open the filing" link. A bill number in a filing must not be resolved against the current Congress blindly.
Change proposed to the PRD, if any: resolve a bill number in filing text to a Congress by the filing date, and drop any match introduced after the filing was posted (that rule would have caught the wrong H.R. 10550). Show an unresolved number as text, not a link.

---

### B8: Who is lobbying on this bill?
Date run: 2026-12-14
Requests:
- Probe of phrase forms, 2025 and 2026: `https://lda.gov/api/v1/filings/?filing_year=YYYY&filing_specific_lobbying_issues=<q>&page_size=1` for `%22NO+FAKES%22`, `%22S.+1367%22`, `%22S.1367%22`, `%22S+1367%22`, `1367`, `%22S.+4591%22`, `%22H.R.+2794%22`, `%22H.R.+8915%22`, `%22NO+FAKES+Act%22`, `NOFAKES`
- Full pull, both years, eight forms: `https://lda.gov/api/v1/filings/?filing_year=YYYY&filing_specific_lobbying_issues=<q>&page_size=25&ordering=dt_posted` (all pages)

What came back (`out/pub-b8-filings.json`, `out/pub-b8-table.json`, `out/pub-b8-by-client.json`):
- Text search splits on punctuation: in 2026, `"S. 1367"` found 68 rows but `"S.1367"` found 60, a different set. One phrase misses filings, so the pull took eight forms. Union: 441 unique filings; 433 confirmed by a local check of the activity text; 1 registration; **416 reports** after amendments replace originals (16 superseded).
- Reports naming **S. 1367** itself: **277**, from **63 client records under 58 client names** (2025 Q1 to 2026 Q3; 2026 Q4 is not filed yet). Reports naming any NO FAKES bill: 416 from 94 client records.
- How spend is shown honestly: LD-2 gives one income or expenses figure per report, covering every issue on it. Only 57 of the 277 reports have a single activity. The table therefore shows "filing amount (whole report, all issues)" beside each "lobbied on S. 1367" row, with the number of activities on that report, and never sums it as spend on the bill.
- Real rows:
  - SPOTIFY USA INC., 2026 Q1, in-house, expenses $530,000 for the whole report, 4 activities, 1 naming S. 1367. Lobbied on S. 1367 / H.R. 2794. `https://lda.gov/filings/public/filing/9c77e617-034a-4699-9be7-ad87582b6061/print/`
  - AMERICAN SOCIETY OF COMPOSERS, AUTHORS AND PUBLISHERS (ASCAP), via THORN RUN PARTNERS, 2026 Q2, income $110,000, 1 activity. Lobbied on S. 1367. `https://lda.gov/filings/public/filing/7f00cbee-62e9-4216-a7bc-2db15d6db6ac/print/`
  - CHAMBER OF COMMERCE OF THE U.S.A., in-house: 2026 Q1 $19,750,000, Q2 $16,950,000, Q3 $16,480,000 (whole-report expenses). This is the clearest case of why the amount cannot be read as spend on one bill.
- Latency: slowest 1,881 ms; none over 3 s. The pull takes about 48 s of wall time because of the 120-a-minute pacing.
- Calls: 77 (21 probe, 56 pages).
- Ambiguous name joins: grouping by client name merged 5 names that each have 2 client records under different registrants (Entertainment Software Association, RIAA, Spotify, Recording Academy, International Trademark Association). Two organizations stay split because the names differ: "VERIZON COMMUNICATIONS INC AND VARIOUS SUBSIDIARIES" and "...INC AND ITS SUBSIDIARIES", and ASCAP and "CAPITOL DOME ADVOCACY OBO AMERICAN SOCIETY OF COMPOSERS...". There is no client identifier shared across registrants.
- Gaps: no spend by bill anywhere; no position on the bill (only "lobbied on"); 2026 Q4 reports are not due until January 2027.

Result: pass (organizations, quarters and amounts, labelled "lobbied on"; amounts are whole-report)
What it means for the design: a bill search must be several phrase searches joined and then checked locally, not one query. Amendments must replace originals before anything is counted. An organization is a group of client records joined by a person's decision, not one ID.
Change proposed to the PRD, if any: the spend column reads "Report total (all issues)" with the activity count; no per-bill spend anywhere. A "same organization?" near-match prompt is needed for client records across registrants (5 of 58 names here).

---

### B9: Which committee members took the least from this set of companies?
Date run: 2026-12-14
Requests:
- `https://unitedstates.github.io/congress-legislators/committee-membership-current.json` (key `SSJU`) and `.../legislators-current.json`
- Per member FEC candidate ID: `https://api.open.fec.gov/v1/candidate/<ID>/committees/?per_page=50&api_key=<KEY>`
- Per B8 client (S. 1367 set): `https://api.open.fec.gov/v1/committees/?q=<name core>&per_page=50&committee_type=Q&committee_type=N&cycle=2026&api_key=<KEY>`, then a second search on one distinctive word when the first found nothing
- Per accepted PAC: `https://api.open.fec.gov/v1/schedules/schedule_b/?committee_id=<PAC>&recipient_committee_id=<each member's principal committee, 27 IDs>&two_year_transaction_period=2026&per_page=100&sort=-disbursement_date&api_key=<KEY>`
- ASCAP's fund (found in B10): `.../schedules/schedule_b/?committee_id=C00228296&two_year_transaction_period=2026&per_page=100`

What came back (`out/pub-b9-ssju-members.json`, `pub-b9-pac-search.json`, `pub-b9-joins.json`, `pub-b9-disbursements.json`, `pub-b9-ranking.json`, `pub-b9-ranking-with-ascap.json`):
- 22 Judiciary members. One, **Darline Graham** (G000608, LIS S441), has no FEC ID in congress-legislators, so no committee can be found for her.
- **Client to PAC joins, 58 client names:** 22 single name match (unconfirmed); 15 ambiguous (several PACs fit, e.g. AMERICAN MEDICAL ASSOCIATION gives 4, AFL-CIO 8, AIPLA 4); 19 none found; 2 single matches that are a different organization, read by eye (ELECTRONIC FRONTIER FOUNDATION to "OREGON FRONTIER PAC"; AMERICAN CIVIL LIBERTIES UNION to "CIVIL & ENVIRONMENTAL CONSULTANTS, INC. - PAC"). In an earlier pass, "TNC (US) HOLDINGS" matched the Tennessee Chamber PAC and "BROADCAST MUSIC, INC." matched Sinclair Broadcast Group PAC. ASCAP's own PAC (THE ASCAP LEGISLATIVE FUND FOR THE ARTS) was missed by the full-name search and found only in B10 by its abbreviation; it was added to the ranking afterwards. Google Client Services LLC matched "GOOGLE LLC NETPAC" and Disney Worldwide Services matched "TWDC ENTERPRISES 18 CORP. EMPLOYEES PAC": both plausible, but neither name is the client's.
- 22 PACs queried (21 single matches plus the ASCAP fund). 17 of them made disbursements to members' principal campaign committees in 2025 to 2026: 159 rows in all (146 from B9's PACs, 13 from the ASCAP fund). Every returned row's recipient was in the filter set, so `recipient_committee_id` is honoured.
- **Ranking, least first** (net of voids and refunds; gross; earmarked pass-through):

| # | Member | Net | Gross | Earmarked | Rows / PACs |
|---|---|---|---|---|---|
| 1 | Chuck Grassley (R) | $0 | $0 | $0 | 0 / 0 |
| 2 | John Kennedy (R) | $0 | $0 | $0 | 0 / 0 |
| 3 | Darline Graham (R) | $0 | $0 | $0 | 0 / 0, no FEC ID |
| 4 | Richard J. Durbin (D) | $0 | $0 | $0 | 0 / 0 |
| 5 | Marsha Blackburn (R) | $1,000 | $4,000 | $0 | 3 / 2 |
| 6 | Peter Welch (D) | $1,500 | $4,000 | $0 | 3 / 2 |
| 7 | Alex Padilla (D) | $4,000 | $4,000 | $0 | 3 / 3 |
| 8 | Mike Lee (R) | $5,000 | $5,000 | $0 | 2 / 2 |
| 9 | Cory A. Booker (D) | $5,000 | $5,000 | $0 | 1 / 1 |
| 10 | Amy Klobuchar (D) | $6,300 | $7,300 | $2,300 | 6 / 2 |
| 11 | Katie Boyd Britt (R) | $7,575 | $7,575 | $1,075 | 6 / 3 |
| 12 | Thom Tillis (R) | $8,000 | $8,000 | $0 | 4 / 3 |
| 13 | Mazie K. Hirono (D) | $8,500 | $8,500 | $0 | 5 / 5 |
| 14 | Josh Hawley (R) | $8,500 | $10,000 | $1,000 | 8 / 5 |
| 15 | Adam B. Schiff (D) | $9,750 | $12,250 | $4,750 | 10 / 3 |
| 16 | Sheldon Whitehouse (D) | $14,500 | $14,500 | $1,000 | 5 / 3 |
| 17 | Eric Schmitt (R) | $15,500 | $15,500 | $5,000 | 11 / 6 |
| 18 | Ted Cruz (R) | $16,475 | $16,800 | $3,975 | 12 / 5 |
| 19 | Richard Blumenthal (D) | $18,050 | $18,050 | $50 | 7 / 5 |
| 20 | John Cornyn (R) | $42,000 | $42,000 | $500 | 15 / 10 |
| 21 | Christopher A. Coons (D) | $56,000 | $56,000 | $1,500 | 27 / 15 |
| 22 | Ashley Moody (R) | $70,100 | $70,100 | $4,600 | 30 / 12 |

- Real rows: ENTERTAINMENT SOFTWARE ASSOCIATION PAC (ESA PAC) to MARSHA FOR SENATE, 2025-05-01, $2,000, `https://docquery.fec.gov/cgi-bin/fecimg/?202506169762160741`. THE ASCAP LEGISLATIVE FUND FOR THE ARTS to MARSHA FOR SENATE, 2026-03-16, −$3,000, "VOIDED PAYMENT, CHECK NOT CASHED", `https://docquery.fec.gov/cgi-bin/fecimg/?202604089857028431`.
- 38 of the rows are NAB PAC items marked "ERMK: <person>": individuals' money passed through, $25,750 in all.
- Latency: slowest 15.4 s. Two `schedule_b` calls without a recipient filter returned **504 after about 15 s**; a committee search on "ACADEMY" took 6.9 s; 4 calls in the final run went over 3 s. The first step's script ran over 3 minutes of wall time while its logged calls totalled 18.8 s; the cause was not found.
- Calls: 150 in the final path (2 GitHub, 148 OpenFEC), plus 60 in a superseded first run.
- Ambiguous name joins: 15 ambiguous plus 22 unconfirmed singles, of 58 names; at least 4 wrong single matches seen across the two passes; 1 real PAC missed.
- Gaps: leadership PACs and joint fundraising committees are not covered (only principal campaign committees). Negative rows (voids, refunds) and earmarks change totals. One member has no FEC ID. No source links a client to its PAC by an identifier: the ASCAP fund's FEC record lists `affiliated_committee_name: "NONE"`.

Result: partial. The ranked list with totals behind it exists, but every company-to-PAC link in it is a name match a person has to confirm.
What it means for the design: this question cannot run end to end without the near-match screen. About two in three client names (37 of 58) produce either an ambiguous or an unconfirmed join, and a third find nothing, some wrongly.
Change proposed to the PRD, if any: the PAC join becomes an explicit step, "Confirm PACs (n to check)", before any ranking is drawn. Search on the full name and on any abbreviation in parentheses. Rankings show net, gross and earmarked separately, and a member with no FEC ID shows "no FEC ID on file", not $0.

---

### B10: What do our own filings and donations show? (ASCAP)
Date run: 2026-12-14
Requests:
- `https://lda.gov/api/v1/clients/?client_name=ASCAP&page_size=25` and `?client_name=American+Society+of+Composers`
- Per client record: `https://lda.gov/api/v1/filings/?client_id=<id>&page_size=25&ordering=dt_posted` (all pages)
- `https://lda.gov/api/v1/registrants/?registrant_name=American+Society+of+Composers` and `?registrant_name=ASCAP`
- `https://lda.gov/api/v1/contributions/?contribution_payee=ASCAP`, `contribution_payee=American+Society+of+Composers`, `contribution_honoree=ASCAP`, `contribution_honoree=American+Society+of+Composers`, `contribution_contributor=ASCAP` (page_size=25, all pages)
- `https://api.open.fec.gov/v1/committees/?q=ASCAP&per_page=50` (also `q=American Society of Composers`, `q=Composers Authors`)
- `.../committee/C00228296/`, `.../committee/C00228296/totals/?cycle=2026`, `.../schedules/schedule_b/?committee_id=C00228296&two_year_transaction_period=2026&per_page=100`, `.../schedules/schedule_a/?committee_id=C00228296&two_year_transaction_period=2026&per_page=5`, and the same for C00179606
- `.../schedules/schedule_a/?contributor_employer=ASCAP&two_year_transaction_period=2026&per_page=5`

What came back (`out/pub-b10-ascap.json`, `pub-b10-ascap-fec.json`, `pub-b10-ascap-fec-count.json`):
- **lda.gov:** 10 client records for ASCAP, one per lobbying firm, with no shared ID; 250 filings from 1999 to 2026. No in-house registration. Three firms filed in 2026:
  - CAPITOL DOME ADVOCACY: registered 2026-02-09; Q1, Q2 and Q3 at $50,000 each.
  - THORN RUN PARTNERS: Q1, Q2 and Q3 2026 at $110,000 each (the same every quarter since 2015 Q2). Its Q2 and Q3 reports name S. 1367 / NO FAKES.
  - RADIUS ADVOCACY, LLC, for client "CAPITOL DOME ADVOCACY OBO AMERICAN SOCIETY OF COMPOSERS, AUTHORS, AND PUBLISHERS": Q1 2026 $110,000, then amendment 1A (2026-07-19) $30,000; Q2 and Q3 $30,000. Its Q3 report names NO FAKES. This is a subcontract through Capitol Dome, so adding it to Capitol Dome's amount may count the same money twice; the records do not say.
  - All 2026 reports use issue code CPT. Example activity (1A): "Performance rights information transparency. Perfomance rights licensing. Artificial intelligence and copyright issues. Artificial intelligence transparency. Performance rights organization licensing issues."
- **LD-203 mentions:** the "ASCAP" text searches return 286 unique items, but **282 belong to ASCAPAC, the Ambulatory Surgery Center Association PAC**. Only 4 are ASCAP's, all old: 2008 Harriet Melvin (QGA) to "ASCAP FUND FOR THE LEGISLATIVE ARTS" $1,000; 2012, 2018 and 2019 James French (Radius) to "ASCAP PAC" $250 and "ASCAP LEGISLATIVE FUND FOR THE ARTS" $2,500 twice. The full name finds 0.
- **FEC:** `q=ASCAP` returns 3 committees, one of them the surgery-centre PAC. ASCAP's: **THE ASCAP LEGISLATIVE FUND FOR THE ARTS (C00228296)**, PAC - Qualified, New York, cycles 1988 to 2026, affiliated "NONE". 2026 cycle to 2026-11-23: receipts $211,982.33 (all from individuals), disbursements $151,928.73; 100 itemized disbursements (count exact), 13 of them to Judiciary members' campaign committees; 111 itemized receipts (e.g. GLASS, PHILIP, DUNVAGEN MUSIC INC, $136.97, 2026-10-13). The second, ASCAP FUND FOR THE ARTS (C00179606), has been inactive since 1984. Individuals giving employer "ASCAP" in 2026: 1,949 rows (text match, unconfirmed).
- Latency: **slowest 64.6 s** (`contributions/?contribution_payee=ASCAP`), and 8 lda.gov calls over 3 s, all on the contributions endpoint; the FEC totals call took 2.0 s.
- Calls: 48 (34 lda.gov, 14 OpenFEC).
- Ambiguous name joins: 10 lda.gov client records joined by name; the ASCAP and ASCAPAC collision (282 of 286 LD-203 items); FEC `q=ASCAP` gives 3 committees, 1 wrong; the ASCAP fund is tied to ASCAP only by its name.
- Gaps: nothing links ASCAP's client records to each other or to its PAC by an identifier. There is no way to tell whether the Radius subcontract amount sits inside Capitol Dome's.

Result: pass (a complete profile; ASCAP is not thin, so Character.AI was not needed)
What it means for the design: a company profile is a set of client records plus a PAC, all joined by name. Text search on a short name collides badly: ASCAP's LD-203 results were 99% another organization.
Change proposed to the PRD, if any: the profile gets a "records grouped as this company" control listing each client record and PAC with a keep or remove choice. Flag "OBO" (on behalf of) clients as subcontracts and keep them out of totals unless the person adds them. Search for LD-203 mentions by exact payee and honoree, not by prefix.

---

### B11: How does our lobbying spend compare with peers? (ASCAP)
Date run: 2026-12-14
Requests:
- Saved data only for two peer groups: `out/pub-b8-filings.json` (NO FAKES, 2026) and `out/ai-filings-2026-ordered.json`
- Toolkit-style screen, per ASCAP registrant: `https://lda.gov/api/v1/filings/?registrant_id=<id>&filing_year=2026&page_size=25` for 401110173 (Capitol Dome), 400534596 (Thorn Run), 400599826 (Radius)

What came back (`out/pub-b11-peers.json`, `out/pub-b11-registrant-*.json`):
- **Peer group 1, the same bill:** 2026 quarterly reports by outside firms that name a NO FAKES bill, after amendments are resolved. Q2: n=39, median $30,000, MAD $20,000, highest $110,000; ASCAP via Thorn Run $110,000 is at the 100th percentile. Q3: n=39, median $34,875, MAD $15,125, highest $150,000; Thorn Run $110,000 at the 97th, Radius $30,000 at the 49th.
- **Peer group 2, the same issue code:** 2026 AI-mention outside-firm reports with a CPT activity. Q1: n=56, Q2: n=57, Q3: n=59, median $50,000 and MAD $10,000 each quarter. ASCAP's filings: Capitol Dome $50,000 (77th, 74th and 71st percentiles), Thorn Run $110,000 (95th, 96th, 97th), Radius $30,000 (34th, 32nd, 31st).
- **Toolkit screen numbers (median and MAD per registrant and filing type; robust z = (x − median) / (1.4826 × MAD)):**
  - Thorn Run (845 filings in 2026): Q1 n=242, median $30,000, MAD $10,000; ASCAP $110,000, z = **5.40**. Q2 and Q3 are the same, z 5.40.
  - Radius: Q1 n=19, median $40,000, MAD $10,000; ASCAP's original Q1 $110,000 gives z = **4.72**, but that figure was replaced by amendment 1A at $30,000. Q2 and Q3: $30,000, z −0.67.
  - Capitol Dome: one client (ASCAP) and n=1, so MAD is 0 and the screen cannot run.
- Latency: slowest 1,298 ms; none over 3 s. Calls: 38 (Thorn Run alone took 34 pages).
- Ambiguous name joins: none new; ASCAP's records were picked by name pattern, as in B10.
- Gaps: the 2026 Q4 reports are not filed yet. In-house filers report expenses and outside firms report income, and the two are not comparable, so peer groups must hold one kind only. lda.gov has no issue-code filter (it is not in the spec's 38 filters), so the issue-code peer group can only be built from data already pulled.

Result: pass, with two faults in the screen to fix before it is ported
What it means for the design: "compared with peers" must name the peer group in plain words, for example "2026 outside-firm reports naming NO FAKES, n=39". The peer screen gives a misleading answer twice here: once on an amount that was later amended, and once on a firm with one client.
Change proposed to the PRD, if any: run the peer screen only on amendment-resolved reports, and show "not enough peers (n=1)" instead of a score when MAD is 0. Add both cases to the port's parity tests.

---

### B12: Do our lobbyists' donation reports match what campaigns reported? (Radius Advocacy, LLC)
Date run: 2026-12-14
Requests:
- `https://lda.gov/api/v1/contributions/?registrant_id=400599826&filing_year=2026&page_size=25` (also 400534596 Thorn Run and 401110173 Capitol Dome, for counts)
- First try: `https://api.open.fec.gov/v1/schedules/schedule_a/?contributor_name=<LAST, FIRST>&min_date=2025-12-01&max_date=2026-08-31&per_page=100&api_key=<KEY>`
- Second try: `.../schedules/schedule_a/?contributor_name=<LAST, FIRST>&two_year_transaction_period=2026&per_page=100`
- Recipient side for unmatched items: `.../committees/?q=<payee name>&per_page=10`, then `.../schedules/schedule_a/?committee_id=<id>&contributor_name=<LAST>&two_year_transaction_period=2026&per_page=50`

What came back (`out/pub-b12-ld203.json`, `pub-b12-fec-schedule-a.json`, `pub-b12-matches.json`, `pub-b12-reverse.json`):
- Radius: 4 LD-203 reports for 2026 (2 with no contributions), 23 FECA items from 2 lobbyists. For scale: Thorn Run has 36 reports and 181 items; Capitol Dome has 1 report and none.
- **After three passes: 21 matched, 2 unmatched.**
  - Pass 1 (date range): 4 matched. Benjamin Staub's search returned **504 after 23.8 s**, which would have read as 16 false "unmatched".
  - Pass 2 (two-year period): 17 matched, 2 ambiguous. Two $2,500 items to EQUALITY PAC (2026-02-12 and 2026-03-11) each fit both FEC rows within ±31 days; an exact-date rule resolves them.
  - Pass 3 (recipient side): 2 more. FEC lists the contributor as "THORSEN, CARL", not CARLYLE.
- Side by side:

| LD-203 (lobbyist, date, amount, payee) | FEC Schedule A | Status |
|---|---|---|
| THORSEN, CARLYLE, 2026-01-03, $1,000, FRIENDS OF DAVE MCCORMICK | FRIENDS OF DAVE MCCORMICK, 2026-01-03, $1,000, "THORSEN, CARL", Takoma Park MD, employer THORSEN FRENCH ADVOCACY, `https://docquery.fec.gov/cgi-bin/fecimg/?202604159857432947` | matched (recipient side) |
| STAUB, BENJAMIN, 2026-05-21, $2,500, WHITEHOUSE FOR SENATE | WHITEHOUSE FOR SENATE, 2026-05-21, $2,500, Washington DC, RADIUS ADVOCACY, `https://docquery.fec.gov/cgi-bin/fecimg/?202607159875208666` | matched |
| THORSEN, CARLYLE, 2026-01-03, $1,000, BRAD KNOTT FOR CONGRESS | no committee found by that payee name | unmatched |
| STAUB, BENJAMIN, 2026-01-20, $1,500, JULIE JOHNSON FOR CONGRESS | no committee found by that payee name | unmatched |

- Reverse direction: 21 FEC rows dated January to June 2026 match no LD-203 item. 19 are WinRed or ActBlue conduit copies or earmark memos; 1 is a −$1,000 refund (Scott Fitzgerald for Congress); 1 is a $1,000 to Scott Fitzgerald for Congress on 2026-03-31, beside the $1,200 that the LD-203 lists.
- The same person appears with different details in each source: the LD-203 address is Chevy Chase, MD; FEC has Takoma Park and Bethesda, MD; FEC employers are "RADIUS ADVOCACY" and "THORSEN FRENCH ADVOCACY". Address or employer cannot confirm or rule out a match.
- Latency: slowest 23.8 s (a 504); after the fix the slowest was 1,055 ms. Calls: 14 (4 lda.gov, 10 OpenFEC).
- Ambiguous name joins: 2 items ambiguous by window (resolved by exact date); 1 name variant (CARL and CARLYLE) behind 2 items; 2 of 4 payee-to-committee lookups found nothing.
- Gaps: no shared ID between an LD-203 payee and an FEC committee; conduit copies inflate the FEC side unless they are removed.

Result: pass (matched and unmatched rows side by side, each with both links)
What it means for the design: the match is fragile in ways a user would never see. A timeout looks like a mismatch, and a nickname looks like a different person. The screen must separate "not found" from "source failed", and must show the near matches.
Change proposed to the PRD, if any: query OpenFEC Schedule A by `two_year_transaction_period`, never by date range alone. Treat 5xx as "could not check", never as "unmatched". Match on amount and exact date first, then on recipient. Drop conduit and memo rows before comparing totals.

---

## Summary (pub)

- **Passed:** B6, B7, B8, B10, B12. **Passed with screen fixes:** B11. **Partial:** B9; the ranking exists, but its company-to-PAC links are unconfirmed name matches.
- **Changed in the plan (proposed):** bills are followed through `/relatedbills`; amendments replace originals before any count or screen; spend is "report total (all issues)"; PAC and company grouping are explicit confirm steps; OpenFEC is queried by two-year period, and 5xx means "could not check".
- **Needs Tarik:** whether B9-type rankings may appear before the person confirms the PAC joins, or only after. Whether "OBO" subcontract amounts are excluded from company totals by default.

## Tool design notes

The calls each question needed, which become the agent's tools:

1. `congress.bill(congress, type, number)` with `actions`, `cosponsors`, `committees`, `relatedbills`, `titles`, `text`. B6 needs all six; follow related bills one level.
2. `congress.resolveBillNumber(text, filedOn)`: infer the Congress from the filing date and reject bills introduced after it (B7).
3. `govinfo.search(query)`: optional title search; it confirmed but added nothing (B6).
4. `lda.filing(uuid)` and the print URL `https://lda.gov/filings/public/filing/<uuid>/print/`, which can be built without a call (B7).
5. `lda.searchFilingsByBill(forms[], years[])`: several phrase forms joined, de-duplicated by `filing_uuid`, amendments resolved (latest `dt_posted` per registrant, client, year and period), then confirmed by a local regex (B8).
6. `lda.clients(name)`, `lda.filings({client_id})`, `lda.filings({registrant_id, filing_year})` (B10, B11).
7. `lda.contributions({registrant_id, filing_year})` (B12) is fast. Avoid `contribution_payee` and `contribution_honoree` text search: 64.6 s, and prefix collisions (B10).
8. `legislators.committee(code)` and `legislators.byBioguide(id)`: static files, cache them (B9).
9. `fec.candidateCommittees(candidate_id)` (B9).
10. `fec.searchCommittees(q, types)`: returns near matches only, never a merge; search the full name and any abbreviation (B9, B10).
11. `fec.committee(id)` and `fec.committeeTotals(id, cycle)` (B10).
12. `fec.disbursements({committee_id, recipient_committee_id[], two_year_transaction_period})`: always filtered (unfiltered calls return 504 after about 15 s); keep `sub_id` and `pdf_url` as the record ID and link; carry voids, refunds and earmarks as flags (B9).
13. `fec.receipts({contributor_name | committee_id, two_year_transaction_period})`: no date-range-only queries; remove conduit and memo copies (B12).
14. `screens.peer({registrant_id, filing_type})`: median and MAD on amendment-resolved reports; return "not enough peers" when n is small or MAD is 0 (B11).
15. One record cache key per source: lda `filing_uuid` (LD-2 and LD-203), FEC `sub_id` with `pdf_url`, Congress `congress/type/number`. Every solid line in B6 to B12 can be drawn from one of these.
