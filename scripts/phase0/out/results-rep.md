# Phase 0 results: Reporter (B1 to B5), broadcast (C1 to C5), Senate join (SJ)

Agent prefix `rep`. Run December 14, 2026. Every number below comes from a file saved in `scripts/phase0/out/` (named under each scenario). Scripts are in `scripts/phase0/rep-*.mjs`. Keys are removed from every URL (`api_key=<KEY>`; lda.gov uses an `Authorization: Token` header).

---

### B1: Who started lobbying on AI bills this year?
Date run: 2026-12-14
Requests:
- `GET https://lda.gov/api/v1/filings/?filing_year=2026&filing_specific_lobbying_issues=%22artificial+intelligence%22&page_size=25&ordering=dt_posted` (count check, unfiltered)
- `GET https://lda.gov/api/v1/filings/?filing_year=2026&filing_specific_lobbying_issues=%22artificial+intelligence%22&page_size=25&ordering=dt_posted&filing_type=RR` and its 12 pages
- Check that each client is new: `GET https://lda.gov/api/v1/filings/?filing_year=2025&page_size=25&client_name=<name>` for each of 117 client names, plus `GET https://lda.gov/api/v1/filings/?filing_year=2025&page_size=1` (unfiltered count)

What came back (`rep-b1-summary.json`, `rep-b1-list.json`, `rep-b1-rr-filings.json`, `rep-b1-prior2025.json`):
- The RR filter applies: the count drops from 3,959 to 277. All 300 rows on 12 pages are RR.
- **True count: 121 unique filings** (by `filing_uuid`). The API's 277 is 2.3 times too high, because each filing repeats once per matching activity. There are 121 client IDs, but lda.gov client IDs are per registrant, so a company that hired two firms appears twice: Salesforce, AMD, Encode AI, Agility Robotics, Peregrine, Teramind, Comcast, Fivetran (written "FIVETRAN" and "FIVETRAN, INC.") and the American Association of Law Libraries. After cleaning names, there are **113 distinct client names**.
- 7 client fields are subcontracts written as free text ("AQUIA GROUP, LLC ON BEHALF OF COMCAST CORPORATION", "BROWNSTEIN HYATT FARBER SCHRECK LLP OBO PALANTIR TECHNOLOGIES INC.", "HARTWELL CAPITOL CONSULTING *ON BEHALF OF DRAI HEALTH)"). 2 use D/B/A. 6 are self-filed (registrant = client).
- Rows: `CHARACTER.AI | HOGAN LOVELLS CADWALADER US LLP (FKA HOGAN LOVELLS US LLP) | posted 2026-02-13 | filing 4e5fc942-3c09-4f9d-b580-aa5f57591a00`; `ANTHROPIC PBC | NAVIGATORS GLOBAL LLC (FORMERLY DC NAVIGATORS, LLC) | posted 2026-03-27 | filing 3be8c1b3-7c0f-4cae-9d66-e4087915a1ca`. The first was posted 2026-01-08 (Automata Technologies Limited, Ark Strategy) and the last 2026-12-04.
- **"New registration" does not mean "new to lobbying."** Of the 117 raw names, 30 filed in 2025 under exactly the same name (for example FANUC America, RR 2025 with Akin Gump, filing f27223c6-4f7d-41eb-9100-b25240c4b222; Anthropic PBC, 2025 RR with Thorn Run Partners, e73580a1-7792-4235-9d16-4a7c067ae887). 17 matched only differently spelled names, such as "AMERICAN SOCIETY OF COMPOSERS, AUTHORS AND PUBLISHERS (ASCAP)" without the comma, so they need a person to decide. 70 had no 2025 records under any matching name (Character.AI is one of them).
- lda.gov's `client_name` filter is a loose match, not an exact one: "US AI" returned 750 rows across 34 other client names, including "US AIRWAYS" and "CASA AIRCRAFT USA" (`rep-b3-usai-timeline.json`).

Latency: 14 calls for the list. The slowest page took 1,222 ms; none went over 3 s. The newness check made 118 calls (the slowest 1,683 ms). Calls: 14 + 118. Ambiguous name joins: 17 of 117 (names that only resembled each other), plus the 9 companies split across two client IDs.
Gaps: no field says "first time this client has lobbied". "Started lobbying" needs a second query per client, by name, across years.
Result: **pass** (de-duplicated list with registrant and date). The answer to the literal question is narrower: 70 of the 117 names have no 2025 record.
What it means for the design: the B1 screen must say "new registrations (a client hired a firm)", not "started lobbying", unless the cross-year check has run. Group by cleaned client name, and show the two-firm companies once with both firms. Parse "on behalf of" and "OBO" into the real client.
Change proposed to the PRD, if any: add a "first seen" check (the client name searched in earlier years, with near matches shown and not merged) to the new-registrations lead, as its first kill check.

---

### B2: Did any new AI lobbying clients or their PACs donate to members of the committee handling the bill?
Date run: 2026-12-14
Requests:
- `GET https://unitedstates.github.io/congress-legislators/committee-membership-current.json` (key `SSJU`) and `legislators-current.json`
- `GET https://api.open.fec.gov/v1/candidate/<S-candidate-id>/committees/?cycle=2026&per_page=50&api_key=<KEY>` (one per senator)
- For each of the 113 cleaned client names: `GET https://api.open.fec.gov/v1/committees/?q=<name>&per_page=20&api_key=<KEY>`, then `GET https://api.open.fec.gov/v1/schedules/schedule_a/?committee_id=<up to 10 member committees>&contributor_name=<name>&two_year_transaction_period=2026&per_page=100&api_key=<KEY>` (3 calls per name), then for each plausible PAC the same Schedule A call with `contributor_id=<PAC committee ID>` in place of the name
- LD-203: `GET https://lda.gov/api/v1/contributions/?filing_year=<2025|2026>&registrant_id=<id>&page_size=25` for each of the 91 registrants on the B1 filings, all pages

What came back (`rep-b2-ssju-members.json`, `rep-b2-fec-joins.json`, `rep-b2-fec-retry.json`, `rep-b2-ld203.json`, `rep-b2-ld203-items.json`, and the failed first run kept as `rep-b2-fec-joins-run1-all-422.json`):
- Committee: 22 members. 21 resolve to a principal campaign committee (22 principal or authorized committees in all). **Darline Graham (R-SC), appointed 2026-07-14, has no FEC candidate ID** in legislators-current, and a name search on OpenFEC found none. Her legislators-current last name is "Graham Nordone"; senate.gov's is "Graham".
- **The first full run returned "none found" for every client, and it was wrong.** OpenFEC answers `422 "Can only specify up to 10 values for committee_id"` when given more than 10, and the script did not check the status. A probe then found AMD's PAC giving $5,000 to Ted Cruz for Senate on 2026-07-30. The second run splits the committees into groups of 10 and records every error.
- Name joins, client to FEC committee: 113 attempts. 95 found no committee that contains the client's name. 15 found one plausible PAC in the second run (16 in run 1, which also had Meta), and every one is still unconfirmed, because no shared identifier exists. 3 were ambiguous: Hartford (3 PACs, including "SHAWMUT NATIONAL CORPORATION POLITICAL ACTION COMMITTEE; (FKA: HARTFORD NAT'L CORP PAC)"), Business Roundtable (3), and ARM (2, neither of which is Arm Ltd.). Name search on Schedule A also matched individuals: 226 receipts for "ARM" and 95 for "SAGE" came from people, not the companies.
- **B2-FINAL. PAC to member, found by the PAC's FEC committee ID once the PAC was picked** (`rep-b2-fec-retry.json`, 23 candidate PACs × 3 committee groups, 70 calls; 2 groups hit 429 in the retry but had answered in the second full run, and both runs found the same 20 receipts). The recipients' own Schedule A reports, 2025 to 2026, show **8 of the 113 new AI clients with a plausible PAC that gave to a Judiciary member: at least 30 receipts, $86,500**:
  - Comcast (COMCAST CORPORATION & NBCUNIVERSAL POLITICAL ACTION COMMITTEE - FEDERAL, C00248716): 6 receipts, $25,000, to Tillis, Cornyn, Coons (3) and Moody. For example Coons $5,000 on 2026-06-04, sub_id 4100520261600561103.
  - Palantir (EMPLOYEES OF PALANTIR TECHNOLOGIES INC. PAC, C00498691): 4 receipts, $12,500, to Britt (2), Cornyn and Schmitt.
  - MassMutual (C00118943): 3 receipts, $10,500, to Cornyn, Britt and Moody.
  - Hartford (C00511444, one of 3 candidate PACs, so **ambiguous**): 3 receipts, $7,000, all to Britt.
  - AMD (C00404483): Ted Cruz for Senate, $5,000 on 2026-07-30, sub_id 4111820261712153783.
  - Anthropic (ANTHROPIC PBC POLITICAL ACTION COMMITTEE, C00946111): 2 receipts, $4,500. Coons $2,500 on 2026-07-24 (sub_id 4091420261598402990) and Moody $2,000 on 2026-09-15 (sub_id 4111820261703111839).
  - Dropbox (DROPBOX INC PAC, C00695304): Ted Cruz, $2,500 on 2026-07-30.
  - Meta (META PLATFORMS, INC. PAC, C00502906): 10 receipts, $19,500, to Cruz, Schmitt (2), Cornyn (2), Moody (2), Padilla, and Coons (2). For example Padilla $2,500 on 2025-12-31, sub_id 4022320261311167270 (`rep-b2-fec-meta.json`). In the second run, Meta's committee search was lost to a 429, which showed up as "no PAC". Run 1 had found the PAC, and the gap was filled afterwards. One group of 2 committees (Welch, Schiff) hit 429 again and is **not checked**.
  - None from the client's own name as contributor beyond these PACs (corporations cannot give directly). The candidate PACs found for the other 11 clients show no receipts on these committees: Armada, C.H. Robinson, BSA, Alliance for a Better Future, Workiva, Salesforce, Toy Association, Guardrails Action, Air Space Intelligence, and the wrong-company candidates for Business Roundtable and ARM. The C.H. Robinson name search timed out (504), but its ID search answered. The second run's 29 errors are kept only as a count and 3 samples (a script flaw), so other committee searches lost to a 429 cannot be ruled out. Meta is the one known case.
- **The two sides of the same donation disagree.** AnthroPAC's own Schedule B (the first 100 of 118 rows, sorted newest first, so it is cut short) lists payments to ALEX PADILLA FOR SENATE $3,500 (2026-09-25), BLUMENTHAL FOR CONNECTICUT $3,500 (2026-09-25), SCHIFF FOR SENATE $3,500 (2026-08-06) and MOODY FOR FLORIDA $2,000 (2026-08-25). The recipients' Schedule A shows only Moody's, dated 2026-09-15, plus Coons'. Padilla, Blumenthal and Schiff do not yet appear on their own committees' reports. The press (B5) names Schiff and Padilla, which matches the PAC's side, not the recipients' side.
- LD-203: 91 registrants, 4,175 reports, 22,150 contribution items, none cut short. Payee or honoree names matched a Judiciary member 1,373 times, or 1,149 after removing contributions reported twice (once by the lobbyist and once by the firm's PAC). 330 of the 1,149 matched on the last name alone. **All 80 "Graham" matches are to Lindsey Graham** ("TEAM GRAHAM, INC. / Lindsey Graham"), not the current member. "Lee" matched "LAUREL LEE FOR CONGRESS" and "SUSIE LEE FOR CONGRESS", and "Kennedy" matched "MIKE KENNEDY FOR UTAH". A strong row: `DLA PIPER LLP (US) | lobbyist SAXBY CHAMBLISS | payee TEXANS FOR SENATOR JOHN CORNYN INC. | honoree John Cornyn | $1,000 | 2025-05-12 | filing d1d1d3a4-8c39-4a5f-85d8-fdb88e95a032`. These are the firm's and its lobbyists' own contributions. They are not the AI client's, and most of these firms have hundreds of clients.

Latency: the slowest OpenFEC call was a Schedule A name search that timed out at 40,097 ms (504, "Query timed out"). 11 OpenFEC calls took over 3 s. The full run made 521 OpenFEC calls and used up the hourly limit (429 OVER_RATE_LIMIT), with 29 errors (504 and 429). The retry made 70 OpenFEC calls (slowest 3,012 ms) and the Meta gap fill made 3. The LD-203 pass made 291 lda.gov calls; the slowest took 1,878 ms and none went over 3 s.
Ambiguous name joins: client to PAC: 3 ambiguous and 16 unconfirmed of 113. LD-203 payee to member: 330 of 1,149 on last name only, and 80 certainly wrong (Graham).
Gaps: no identifier links an lda.gov client to an FEC committee. No FEC ID for an appointed senator. Schedule A name search times out across many committees. The LD-203 report does not say which client, if any, a contribution relates to.
Result: **partial pass**. Donations are matched to named members for 8 clients, but each match rests on a client-to-PAC name join that a person must confirm (1 of the 8, Hartford, is ambiguous). The recipient-side search misses donations that the PAC has already reported. The LD-203 side gives many matches that are the firm's, not the client's.
What it means for the design: query both sides of a PAC donation (the PAC's Schedule B and the recipient's Schedule A) and show both, labelled by who reported it. A donation on one side only is "reported by the PAC, not yet by the campaign", not absent. FEC calls must check the status and show "this source did not answer" rather than "no records found". A silent 422 turned into a false "none found", which breaks product rule 5 the other way round. Client-to-PAC must go through a near-match screen every time (19 of 113 clients needed one), and after a person confirms the PAC, the donations are found by FEC committee ID, not by name. Senator matching must use bioguide, LIS and FEC IDs, never last names.
Change proposed to the PRD, if any: (1) a "source failed" state, separate from "no records found", in every panel. (2) An OpenFEC budget: one B2 question over 113 clients costs about 500 calls, half the hourly limit, so cache committee lists and PAC IDs, and confirm the PAC before searching. (3) Label LD-203 rows "contributions reported by the lobbying firm or its lobbyists", never as the client's.

---

### B3: Find a connection that has already been reported in the press
Date run: 2026-12-14
Requests:
- Exa: `POST https://api.exa.ai/search` (header `x-api-key`), body `{"query": ..., "numResults": 8, "type": "auto", "category": "news", "startPublishedDate": "2026-01-01T00:00:00.000Z", "contents": {"text": {"maxCharacters": 1500}}}`, with 4 queries (`rep-b3-exa.json`) and 2 more (`rep-b5-exa-usai.json`)
- Records, without the firm's name: `GET https://lda.gov/api/v1/filings/?filing_year=<2025|2026>&client_name=ANTHROPIC&page_size=25&ordering=dt_posted` (all pages)
- Second test: `GET https://lda.gov/api/v1/filings/?client_name=US+AI&page_size=25&ordering=dt_posted` (all years, 30 pages)

The press connection (web result, Exa): "Anthropic pays $740,000 to lobbying firm linked to Rubio", cryptobriefing.com, 2026-11-17 (https://cryptobriefing.com/anthropic-lobbying-firm-linked-to-rubio/), and the same claim at mixedtimes.com, magica.com and aib.vote that day. The claim: Continental Strategy reported $740,000 from Anthropic over six quarters; Alberto Martinez, Rubio's former Senate chief of staff, is on all six reports; the April to June report lists the National Security Council and the July to September report lists the State Department; Ballard Partners was paid $890,000.

What the records alone show (`rep-b3-anthropic-filings.json`, `rep-b3-anthropic-byregistrant.json`): the client-name walk found 56 rows under 4 spellings ("ANTHROPIC", "ANTHROPIC, PBC", "ANTHROPIC PBC", "AQUIA GROUP ON BEHALF OF ANTHROPIC, PBC"). There were 41 quarterly reports once amendments replace the originals, from 9 registrants. Ranked by reported amount:
- `ANTHROPIC` (self-filed) expenses $8,770,000 over 7 reports; `BALLARD PARTNERS` income $890,000 over 3; **`CONTINENTAL STRATEGY, LLC` income $740,000 over 6**; `AQUIA GROUP INC.` $420,000 over 7; then Fierce, Kountoupes Denham, Avenue Solutions, Thorn Run and Navigators.
- Continental's six reports: Q2 2025 $90,000 (5fff5235-f4d1-4296-bca8-1d1c78567a8d), Q3 2025 $90,000, Q4 2025 $110,000, Q1 2026 $150,000, Q2 2026 $150,000 (94ed28d3-d272-40ba-994d-34045d92c6da), Q3 2026 $150,000 (abc974e3-a2b3-41a8-aa82-08e2fae4756c). The Q2 2026 entities include "Natl Security Council (NSC)" and the Q3 2026 entities include "State, Dept of (DOS)". ALBERTO MARTINEZ is listed on all 6 reports, with covered position "Former Chief of Staff to Marco Rubio".

So the records reach every fact in the claim that the filings can hold (the amount, the six quarters, the NSC and State listings, the named lobbyist and his covered position) **without being told the firm's name**. They do not reach the family tie the articles report (a White House chief of staff's daughter as a partner), because filings do not carry it.

**But the AI-lobbying route does not reach it.** Continental's Anthropic filings describe the issue as "AI development and national security". The word "artificial intelligence" never appears, so none of the seven is in the 2,731-filing AI set, and B1-style searches miss them.

Second test (`rep-b3-usai-timeline.json`): Legis1 (2026-08-19, https://legis1.com/news/ai-lobbying-strategy-us-hires-continental-for) reported that US AI hired Continental Strategy, after Stinson LLP in Q1 2026 and Michael Best in 2018 and 2019. The records show 4 filings for exactly "US AI", all from Stinson: RR (ab205a2f-b85f-414a-82f2-2bd17a6f5840), Q1 income $80,000 and its amendment, and a Q2 termination at $30,000. The article says "expenses"; the filing reports the firm's income. Continental's filings are under another name, "UNITED SOLUTIONS, LLC (D/B/A US AI)": an RR (b490542b-b19c-407b-83c2-73b00005b04f) and Q3 2026 income $34,194 (85113328-0d53-43d6-823d-ad0b1c8c4b44). An exact-name filter drops those, and only a near-match screen joins them. No 2018 or 2019 Michael Best filing appeared under either name in this search.

Latency: Exa 1,284 to 2,661 ms per query. lda.gov: 3 calls for Anthropic (slowest 1,989 ms) and 30 for US AI (slowest 2,562 ms). None went over 3 s.
Calls: 6 Exa and 33 lda.gov. Ambiguous name joins: 4 spellings of Anthropic that all needed joining, 1 D/B/A for US AI, and 34 unrelated names caught by the loose "US AI" filter.
Gaps: family and employment ties outside covered positions. Earlier client names that differ (the Michael Best filings).
Result: **pass** for Anthropic and Continental Strategy (records reach it, given a client-name walk). **Partial** for US AI (reaches it only through a near match, and misses the 2018 and 2019 history).
What it means for the design: "who lobbies for X" must search by client name across all issues, not inside the AI-phrase set. The issue text says "AI" as often as "artificial intelligence".
Change proposed to the PRD, if any: issue searches should send several terms ("artificial intelligence", "AI ", "machine learning") and remove repeats by `filing_uuid`. The client walk is a tool of its own, and always ends at a near-match screen for spelling variants and D/B/A names.

---

### B4: Ask about a company with no lobbying or donations
Date run: 2026-12-14
Requests (`rep-b4.json`), for "Ravelry", "37signals" and "Kagi":
- `GET https://lda.gov/api/v1/filings/?page_size=1` (unfiltered: 2,005,134, which proves the filter is applied)
- `GET https://lda.gov/api/v1/filings/?client_name=<name>&page_size=25`
- `GET https://lda.gov/api/v1/registrants/?registrant_name=<name>&page_size=25`
- `GET https://api.open.fec.gov/v1/committees/?q=<name>&per_page=20&api_key=<KEY>`
- `GET https://api.open.fec.gov/v1/schedules/schedule_a/?contributor_name=<name>&two_year_transaction_period=<2026|2024>&per_page=20&api_key=<KEY>`

What came back:
- **Ravelry**, the knitting community site: lda.gov client filings 0, registrants 0; FEC committees 0, receipts 2026 0, receipts 2024 0. All five calls returned 200. **No records found.**
- 37signals: also 0 everywhere.
- Kagi: **not** a clean zero. lda.gov returned 6 filings for "KAGINS INC", a near match and not the same company, and both FEC Schedule A searches returned 504 after about 15 s. The honest answer for Kagi is "near matches found, FEC did not answer", not "no records found".

Latency: the slowest call was 15,449 ms (FEC Schedule A for Kagi, 504). 2 calls went over 3 s, both 504. Calls: 7 lda.gov and 9 OpenFEC.
Ambiguous name joins: 1 (Kagi to KAGINS INC).
Result: **pass** (Ravelry: "no records found", nothing drawn).
What it means for the design: three outcomes, not two: no records; near matches to review; source did not answer. A timed-out FEC search must never be shown as zero. A name search on Schedule A with no committee filter is slow enough to need a loading state and a time limit.
Change proposed to the PRD, if any: the "no records found" screen lists each source checked, its status and its count, so a 504 shows up as a 504.

---

### B5: Has this connection already been reported?
Date run: 2026-12-14
Requests: Exa `POST https://api.exa.ai/search` (same body as B3), with "US AI hires Continental Strategy lobbying" and "US AI Stinson LLP lobbying registration 2026" (`rep-b5-exa-usai.json`), and "Anthropic PAC AnthroPAC donations senators Coons Moody" and "Anthropic political action committee first contributions 2026" (`rep-b5-exa-anthropac.json`).

What came back (all **web results**, not records):
- For B3 (Anthropic and Continental Strategy): cryptobriefing.com, 2026-11-17, "Anthropic pays $740,000 to lobbying firm linked to Rubio", https://cryptobriefing.com/anthropic-lobbying-firm-linked-to-rubio/ ; mixedtimes.com, 2026-11-17, https://www.mixedtimes.com/politics/anthropic-paid-rubios-ex-chief-of-staffs-firm-740000-after-the-jensen-memo-it-lobbied-his-nsc ; magica.com, 2026-11-17, https://magica.com/news/anthropic-continental-strategy-rubio-aide-lobbying-nsc ; aib.vote, 2026-11-17, https://www.aib.vote/en/news/anthropic-lobbying-rubio-offices-disclosures .
- For B3's second test (US AI): Legis1, 2026-08-19, https://legis1.com/news/ai-lobbying-strategy-us-hires-continental-for .
- For B2 (AnthroPAC to Judiciary members): The Herald Business, 2026-10-16, https://biz.heraldcorp.com/article/10904770 names Ashley Moody, Chris Coons, Adam Schiff and Alex Padilla among the Q3 recipients. The Hill, 2026-10-15, https://thehill.com/policy/technology/6150160-anthropicpac-spending-q3-ai/ covers the same Q3 report (its text did not name the senators). techflowpost.com, 2026-11-13, https://www.techflowpost.com/article/35368 reports that Coons received $2,500 from AnthroPAC in July, which matches the Schedule A record (B2-FINAL).
- None of these outlets was checked beyond its Exa text excerpt. Several (magica.com, mixedtimes.com, aib.vote) are not established outlets, and a reporter should weigh them as such.

Latency: 1,165 to 2,583 ms per Exa call. Calls: 4. Ambiguous name joins: none (web results are never joined to records).
Result: **pass** (outlet, date and link, labelled as web results).
What it means for the design: the prior-coverage panel can come from Exa alone in about 2 s. It must show the outlet's domain, because the results mix national outlets with aggregator sites. When an article names more people than the records reach (here Schiff and Padilla, see B2-FINAL), the panel should say so, not hide the difference.
Change proposed to the PRD, if any: none beyond showing each web result's domain prominently.

---

### C1: Build the producer's map by hand from real records
Date run: 2026-12-14
Requests: `GET https://api.congress.gov/v3/bill/119/s/1367?format=json&api_key=<KEY>`, `.../relatedbills`, `.../committees` (`rep-c-bill-s1367.json`). The lobbying side comes from the saved `ai-filings-2026-ordered.json` (no new calls), checked against a live search: `GET https://lda.gov/api/v1/filings/?filing_year=2026&filing_period=third_quarter&filing_specific_lobbying_issues=%221367%22&page_size=25&ordering=dt_posted` (`rep-c-live-1367-q3.json`).

What came back:
- S. 1367, "NO FAKES Act of 2025", introduced 2025-04-09, sponsor Sen. Coons, Christopher A. [D-DE], latest action "Read twice and referred to the Committee on the Judiciary." (Judiciary, ssju00). **Related bills, from CRS: H.R. 2794 "NO FAKES Act of 2025" (the House companion), and S. 4591 and H.R. 8915, both "NO FAKES Act of 2026".**
- In the AI set, 96 filings name S. 1367 by number (90 once amendments replace originals; 28 in Q3 2026, or 29 counting an amended original). Filtering on "NO FAKES" instead gives 136. 41 of those name only another NO FAKES bill (H.R. 2794 in 71 filings, S. 4591 in 38, H.R. 8915 in 22). My first path wrongly drew Verizon on S. 1367: its filing names "H.R. 2794: NO FAKES Act of 2025", not S. 1367. The path now matches the bill number only.
- Path (`rep-c-path.json`), 5 nodes and 4 links, the largest Q3 2026 clients by reported amount among those with a former official on the S. 1367 activity:
  1. S. 1367 → CHAMBER OF COMMERCE OF THE U.S.A., "LD-2 Q3 · lobbied on S. 1367 · 3rd Quarter 2026 · expenses $16,480,000 (whole filing, all issues)", filing 3754d07c-7ecc-4531-85c0-e4c3de7642a6. Excerpt: "American Broadband Deployment Act of 2025 H.R. 2794/S. 1367, The No Fakes Act". It ranks 1st of 28.
  2. Chamber → JONATHAN BURKS, the same filing; covered position "Budget Analyst & Policy Director, House Committee on the Budget (2010-2015); Policy Advisor, Senate Republican Leader (2015); National Security Adviser, Speaker of the House (2015-2016); Chief of Staff, Speaker of the House (2016-2019)".
  3. S. 1367 → PARAMOUNT SKYDANCE CORPORATION, "expenses $1,970,000 (whole filing, all issues)", filing 6045e588-26e4-45a0-a7ad-546700be281d. Excerpt: "H.R.2794 / S.1367, NO FAKES Act." It ranks 8th; ranks 2 to 7 (Meta, AMA, Amazon, Google, NAB, Microsoft) list no former official on that activity.
  4. Paramount → SHUWANZA GOFF, the same filing; covered position "Office of Leader Steny Hoyer (2008-2021) ... White House Office of Leg. Affairs (2021-2025): Deputy Asst. to President/Deputy Dir., Asst. to the President/Dir."
- The live "1367" search returned 21 rows, 17 unique, and 16 that name S. 1367. Only 11 of the AI set's 29 Q3 filings are among them. **lda.gov's phrase search matches "S. 1367" but not "S.1367"** (it missed RIAA's "S.1367/H.R.2794" and AMA's "S.1367 - NO FAKE"). It found 5 that are outside the AI set, the largest Digital Media Assn at $123,051, so none would change the path.
- One filer labels "S.1367" as COPPA (CCIA's text reads "...Privacy Protection Act (COPPA) S.1367 / H.R.279..."). The filing's text is shown as written and is not corrected.

Latency: Congress.gov at most 992 ms (3 calls). lda.gov live check 2 calls, at most 1,403 ms. None went over 3 s.
Result: **pass** (5 nodes, every link cites a filing).
What it means for the design: the bill tool must search several spellings ("S. 1367", "S.1367", the House companion, the short title) and then keep only filings that name the bill's own number. A short title alone matches four different bills. The amounts are whole-filing totals across every issue, so the label must say so. Rank clients within one quarter, and say whether the amount is income (firm) or expenses (in-house).
Change proposed to the PRD, if any: a link "lobbied on S. 1367" needs the number in the filing text. A filing that names only the companion (H.R. 2794) is drawn to the companion bill node, not to S. 1367.

### C2: Every link on that path is a filed record, none inferred
Result: **pass**. All 4 links are solid and each cites one `filing_uuid` and its `filing_document_url`. The bill node is the Congress.gov record. `excluded.inferred_links` is empty. One link was removed before saving (Verizon, which named H.R. 2794 only, see C1) rather than kept as inferred.

### C3: The whole path can be saved and replayed with no live calls
Request: `node scripts/phase0/rep-c-replay.mjs`. The script replaces `globalThis.fetch` with a function that throws, imports nothing that touches the network, and reads only `out/rep-c-path.json`. Output saved as `rep-c-replay-output.txt`.
What came back: all 4 steps redrawn with labels, filing IDs, document links and covered positions; `allLinksHaveFiling: true`; exit code 0.
Result: **pass**.
What it means for the design: a locked step needs only nodes, links, label text, `filing_uuid`, `filing_document_url` and the activity excerpt and covered position text. That is about 5 KB for this path.

### C4: Each step can be read from across a room
Deferred: checked later against the presentation mockup at 1920 by 1080.

### C5: Nothing on the path states motive
Result: **pass**. The replay script checks each label: it starts with a record type ("LD-2 Q3"), has a date or an amount, and contains none of for, against, support, oppose, influence, reward, favor, push, "in exchange". All 4 pass. The covered-position text is quoted from the filing, not written by us.

---

### SJ: Senate join (every senator in the latest 2026 vote resolves to one bioguide ID)
Date run: 2026-12-14
Requests: `GET https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_119_2.xml`, `GET https://www.senate.gov/legislative/LIS/roll_call_votes/vote1192/vote_119_2_00306.xml` (browser User-Agent), `GET https://unitedstates.github.io/congress-legislators/legislators-current.json`. The script fetched the menu and the vote file twice, once timed and once to save it, so 5 requests in all.
What came back (`rep-sj-join.json`, `rep-sj-vote_119_2_00306.xml`, `rep-sj-vote-menu.xml`): vote 306, December 11, 2026, 08:57 PM, "Motion to Invoke Cloture: James Cody Hiland to be U.S. Circuit Judge for the Eighth Circuit". **100 senators, 100 resolved to exactly one bioguide ID, 0 unresolved, 0 multiple, 100 distinct.** One senator has no FEC ID: Graham (R-SC), LIS S441, bioguide G000608, Darline Graham, appointed 2026-07-14. senate.gov's last name is "Graham" and legislators-current's is "Graham Nordone", so a name join would have failed where the LIS join did not.
Latency: at most 306 ms. Calls: 5. Ambiguous name joins: 0 (ID join).
Result: **pass**.
What it means for the design: decision 005 holds. Join on `lis_member_id` only. Expect appointed senators with no FEC ID, and show "no campaign committee on file" for them, not "no donations".

---

## Tool design notes

The calls each question needed, which becomes the agent's tool list:

1. **lda_filings_search(issue_terms[], year, period?, filing_type?)**: several quoted terms, all pages, repeats removed by `filing_uuid`, amendments replacing originals. Returns the real unique count, never the API's `count`. (B1, C1)
2. **lda_client_walk(name, years[])**: `client_name` across years and all issues. Returns exact matches, plus near matches (D/B/A, spelling, "on behalf of") for a person to confirm. (B1 newness, B3)
3. **lda_contributions(registrant_id | lobbyist_id, years[])**: LD-203 items, repeats removed (the lobbyist's and the firm's PAC reports overlap). Labelled as the firm's or lobbyist's contributions. (B2)
4. **bill_lookup(congress, type, number)**: Congress.gov bill, related bills and committees. The related bills feed the spelling list for tool 1. (C1)
5. **committee_members(thomas_id)** and **member_ids(bioguide)**: from congress-legislators, giving bioguide, LIS and FEC candidate IDs. (B2, SJ)
6. **fec_candidate_committees(candidate_id, cycle)**: principal and authorized committees. (B2)
7. **fec_committee_search(q)**: client to PAC candidates; always ends at a near-match screen. (B2, B4)
8. **fec_receipts(committee_ids[] ≤ 10 per call, contributor_id | contributor_name, period)**: split into groups of 10, check every status, and return "failed" separately from "zero". Prefer `contributor_id` once the PAC is confirmed; name search times out (504, 15 to 40 s). (B2, B4)
9. **senate_vote(congress, session, number)** and **senate_vote_menu**: XML with a browser User-Agent; join on `lis_member_id`. (SJ)
10. **web_context(query)**: Exa, news category, date floor; results labelled as web results with the domain shown. (B3, B5)
11. **replay(path.json)**: reads saved records only. (C3)

Budget per question, measured: B1 is 14 calls (plus 118 for the newness check). B2 is about 25 setup calls, about 500 OpenFEC calls for 113 clients (half the hourly limit, and it hit 429), and 291 lda.gov calls for LD-203. B3 is 3 to 30 lda.gov and 1 to 4 Exa. B4 is 5 per company. C1 is 3 Congress.gov calls plus saved filings. SJ is 3.

Slow calls needing a loading state or a cache: OpenFEC Schedule A by name (504 at 15 to 40 s), OpenFEC candidate committees (up to 4.3 s), and paging through lda.gov (12 to 30 pages at 0.5 to 2.6 s each, plus the 520 ms pacing).
