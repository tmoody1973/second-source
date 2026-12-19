# Scenario results: Phase 0

Date run: December 14, 2026, against the live services. The scripts are in `scripts/phase0/`, and every quoted row is in a saved file in `scripts/phase0/out/`. Keys were masked in all output; a scan of all 189 saved files found none.

Part A was run by Claude. Parts B and C, and the model and repair tests, were run by three helper agents working from `scripts/phase0/BRIEF.md`. Their B and C sections are copied below as they wrote them. Claude spot-checked these figures against the saved files and they match: the B1 count (121), the B3 filings and income (7 filings, $740,000), the Senate join (100 of 100), the bill records for S. 4591, H.R. 2794 and H.R. 8915, the appointed senator (Darline Graham, G000608), the answer-key row counts, the 45 model replies, and the $1.10 total spend. Every other figure is as the helper reported it and was not re-checked.

The summary and the decisions for Tarik are at the end.

## Part A: does each source answer?

All ten passed on the first run of `node --env-file=.env.local scripts/scenarios.mjs`; the script needed no fixes. Output: `scripts/phase0/out/part-a.txt`.

| ID | Result | What came back |
|---|---|---|
| A1 | pass | count 3,987 (the same as December 12), 1.8 s. **Read the warning below: this counts activities, not filings.** |
| A2 | pass | count 290; first clients include Fanuc America, ASCAP and Character.AI |
| A3 | pass | 48 non-empty covered positions in 15 filings on the first page |
| A4 | pass | contributions count 20,220, 0.3 s; no server error this time |
| A5 | pass | an unknown filter returns the unfiltered count (84,475), so every filter must be checked by comparing counts |
| A6 | pass | OpenFEC committees: 5 rows, 0.6 s |
| A7 | pass | Congress.gov bills: 5 rows, 1.2 s |
| A8 | pass | portrait link present; **no committee data on the member record**, so committees come from congress-legislators |
| A9 | pass | GovInfo: 42 collections, **3.4 s** |
| A10 | pass | Exa: 3 results, **3.4 s** |

Requests: as in `scripts/scenarios.mjs`, keys removed: `https://lda.gov/api/v1/filings/?filing_year=2026&filing_specific_lobbying_issues=artificial+intelligence&page_size=25` (A1, plus `&filing_type=RR` for A2), `/contributions/?filing_year=2026&page_size=5` (A4), `https://api.open.fec.gov/v1/committees/?q=technology&per_page=5` (A6), `https://api.congress.gov/v3/bill/119?format=json&limit=5` (A7), `/v3/member?currentMember=true&limit=1`, then `/v3/member/{bioguideId}` (A8), `https://api.govinfo.gov/collections` (A9), `POST https://api.exa.ai/search` (A10).

### Found while running Part A: how lda.gov counts

From lda.gov's own API specification (OpenAPI 3.0.2, saved as `scripts/phase0/out/lda-openapi.yaml` from `https://lda.gov/api/openapi/v1/`). Context7 has no entry for lda.gov.

- **The count is of activities, not filings.** lda.gov returns one row for each matching lobbying activity. For `"artificial intelligence"` in 2026 the API says 3,959, but there are 2,731 unique filings. 91 of the 92 repeats checked sat on the same page as the original (`scripts/phase0/check-dupes.mjs`). New registrations: the API says 277, and there are 121 unique (B1). Every count shown in the app must come after removing repeats by `filing_uuid`. `HANDOFF.md`'s "3,987 AI filings" and "290 new registrations" are activity counts.
- **Unquoted words are joined by OR.** Phrases need quote marks. Here the difference was small: 3,987 unquoted against 3,959 quoted.
- **Sorting:** `ordering=dt_posted` works (prefix `-` to reverse). It does not change the repeats.
- **Filings say "AI" as well as "artificial intelligence"** (B3). Adding `OR "AI"` raises the activity count from 3,959 to 6,292. Whether "AI" adds noise was not measured.

## Part B: the questions people will actually ask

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

## Part C: the broadcast scenario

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

## Added checks from the design (decisions 001 to 007)

### SJ: Senate join (every senator in the latest 2026 vote resolves to one bioguide ID)
Date run: 2026-12-14
Requests: `GET https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_119_2.xml`, `GET https://www.senate.gov/legislative/LIS/roll_call_votes/vote1192/vote_119_2_00306.xml` (browser User-Agent), `GET https://unitedstates.github.io/congress-legislators/legislators-current.json`. The script fetched the menu and the vote file twice, once timed and once to save it, so 5 requests in all.
What came back (`rep-sj-join.json`, `rep-sj-vote_119_2_00306.xml`, `rep-sj-vote-menu.xml`): vote 306, December 11, 2026, 08:57 PM, "Motion to Invoke Cloture: James Cody Hiland to be U.S. Circuit Judge for the Eighth Circuit". **100 senators, 100 resolved to exactly one bioguide ID, 0 unresolved, 0 multiple, 100 distinct.** One senator has no FEC ID: Graham (R-SC), LIS S441, bioguide G000608, Darline Graham, appointed 2026-07-14. senate.gov's last name is "Graham" and legislators-current's is "Graham Nordone", so a name join would have failed where the LIS join did not.
Latency: at most 306 ms. Calls: 5. Ambiguous name joins: 0 (ID join).
Result: **pass**.
What it means for the design: decision 005 holds. Join on `lis_member_id` only. Expect appointed senators with no FEC ID, and show "no campaign committee on file" for them, not "no donations".

---

### Model test (decision 003)

**Set-up.** A 14-component throwaway library close to `COMPONENTS.md` (Stack root; MapCanvas, MapNode{id, kind, label, recordId}, MapLink{from, to, recordId, solid, relationship}; Panel with LeadCard, CheckSteps/CheckStep, FilingCard/FilingPart, Explainer, WatchForm, NoRecords, TextBlock), built with `@openuidev/lang-core` 1.3.0 `defineComponent`/`createLibrary`. The spec is the shape `openui generate --spec` writes (`{...library.toSpec(), schema: library.toJSONSchema()}`, saved as `mdl-openui.spec.json`), and both system prompts come from OpenUI's own `generateSystemPrompt` (`mdl-system-prompt.txt`, 5,423 chars; `mdl-system-prompt-edit.txt` with `editMode: true`, 6,561 chars). No examples and no tools were passed in the prompt options. The record cache is 15 real 2026 filings from `ai-filings-2026-ordered.json` (11 registrations from DLA Piper, Invariant and BGR, plus Character.AI's registration and three quarterly reports via Hogan Lovells), saved as `mdl-record-cache.json`, sent as JSON in every user message.

Requests: (1) reporter, "Who started lobbying on AI bills this year?"; (2) student, same; (3) "go deeper" on a node from that model's own reply 1, in edit mode, with reply 1 as the previous assistant turn; (4) "Watch for new filings by FIVETRAN, INC."; (5) "What AI lobbying has Hasbro, Inc. filed this year?" (0 filings name Hasbro among all 2,731 saved AI filings). Each model got all five three times (runs 1 to 3), `stream: true`, through `POST https://ai-gateway.vercel.sh/v1/chat/completions`. "Valid" is the `isValid` rule from `autofix.mdx` on `createParser(spec.schema, spec.root)`; for request 3 it is the program after `mergeStatements(reply1, patch)`.

**Per model, 15 replies each**

| Model | Valid | Record IDs not in cache | Median first token s | Median total s | Reply 1 total s (3 runs) | Tap (req 3) first token / total s (3 runs) | First MapNode line, run 3: req 1 / req 3 s | Mean cost per reply $ | Total spend $ |
|---|---|---|---|---|---|---|---|---|---|
| anthropic/claude-sonnet-5.5 | 15/15 | 0 | 5.89 | 20.4 | 30.93 / 29.95 / 26.11 | 10.84, 8.56, 10.61 / 24.08, 17.79, 24.58 | 10.01 / 11.81 | 0.0547 | 0.8207 |
| openai/gpt-6-luna-fast | 15/15 | 0 | 2.98 | 4.47 | 12.43 / 17.28 / 16.7 | 3.99, 2.98, 1.93 / 6.16, 4.47, 3.38 | 10.84 / 2.51 | 0.0023 | 0.0343 |
| google/gemini-3.8-flash | 15/15 | 0 | 11.62 | 19.83 | 22.21 / 25.64 / 27.42 | 18.46, 10.15, 19.04 / 27.15, 19.83, 29.76 | 17.14 / 19.93 | 0.0164 | 0.2462 |

Total spend for all 45 replies (gateway-reported `usage.cost`): **$1.1013**.

The full 45-row table (tokens, reasoning tokens, nodes, links, solid links, NoRecords count, first statement time) is in `mdl-summary.md`. "First MapNode line" was added for run 3 only, because the first complete statement is always `root = Stack([...])`, which draws nothing; Gemini writes its panel before its map (in run 2 its first MapNode was line 26 of 44).

**Other measured points**

- **Record IDs.** No reply named a recordId (or any UUID-shaped string) outside the cache: 0 across 45. A second, stricter check (`summarize.mjs`) asked whether each solid link's cited filing actually names both ends of the link (loose text match on the node labels): 0 misses across every solid link drawn. One Sonnet tap drew a solid link from lobbyist Paul Nemetz to "Rep. Josh Gottheimer"; the cited filing's covered-position field reads "Scheduler, Rep. Josh Gottheimer (2019-2021)", so it is grounded, but it puts a member of Congress on the map from a lobbyist's past job.
- **No records (request 5).** All 9 replies used NoRecords and drew 0 links and 0 nodes. Gemini added an unrequested WatchForm for Hasbro in all 3 of its runs.
- **Watch (request 4).** All 9 replies produced a WatchForm for FIVETRAN, INC. with clientId 73516 filled from the record.
- **Edit mode (request 3).** Every patch merged into a valid program, and no patch was valid on its own (expected: it refers to statements from reply 1). Patches were 26 to 38 statements for Sonnet and Gemini and 7 to 11 for Luna; 0 or 1 statement per patch was an unchanged copy of reply 1, so the size is new nodes and links, not re-emission. Every patch re-declares the whole `MapCanvas` (or its `nodes`/`links` arrays). In 8 of 9 patches that statement comes before the new MapNode statements it lists (Gemini run 1 is the exception), so a merge that adds finished lines as they stream sees references to nodes that have not arrived yet.
- **Map coverage varies for Luna.** Its reporter reply drew 2 nodes in run 1 and 12 in run 2; its student reply drew 12, 2 and 5. Sonnet drew 12 every time on requests 1 and 2 (the 12-node cap), Gemini 11 or 12.
- **Reasoning.** All three models spent reasoning tokens before writing (for example in run 3, request 1: Sonnet 1,124, Luna 1,690, Gemini 2,703, from `usage.completion_tokens_details`), and the gateway streamed no reasoning text, so first-token time is mostly thinking time.
- **Wording.** No reply said "lobbied for" or "lobbied against". Three replies (Sonnet run 2 watch, Luna run 2 student, Luna run 3 reporter) contain "lobbying for the first time" or "lobbying for a client", which a plain phrase filter for "lobbying for" would wrongly flag.
- **Prices.** `GET https://ai-gateway.vercel.sh/v1/models` does list pricing (saved in `mdl-gateway-models.json`): per token, Sonnet 5.5 input $0.000002 / output $0.00001; Luna-fast $0.0000002 / $0.000001; Gemini 3.8 Flash $0.00000075 / $0.00000375. The streamed `usage` also carries `cost`, `market_cost` and `gateway_cost`, which are the figures used here; they include cache discounts (Luna and Gemini replies showed `cached_tokens` up to 7,570).

### A11: OpenUI Autofix (decision 004)

Check A11 (decision 004): does the Thesys key work on Autofix, and how long does one repair take? Script `mdl/autofix.mjs`, results `mdl-autofix.json`.

Input: Sonnet's valid run-1 reporter reply, broken two ways: one MapLink's `solid` set to the string `"yes"` (local parser: `type-mismatch`) and the last line cut 25 characters short (local parser: `incomplete`). Saved as `mdl-replies/autofix_input-broken.txt`. Request shape as in `autofix.mdx` "Without an SDK": `POST https://api.thesys.dev/v1/autofix`, `Authorization: Bearer`, first message a system turn from `generateSystemPrompt({ cloud: true, library: spec })`, generation last as an assistant turn.

| Call | Context before the generation | HTTP | fix_summary.status | Seconds | Fixed text parses (isValid) |
|---|---|---|---|---|---|
| Broken, with the record-laden user turn | 21,787 chars | 400 "messages must hold at most 8000 characters before the generation" | none | 0.47 | n/a |
| Broken, question only | 69 chars | 200 | `fixed` | 4.57 | yes; 0 record IDs outside the cache |
| Valid, question only | 69 chars | 200 | `already_valid` (usage 0 tokens) | 0.10 | yes, returned unchanged |

- **Key variable.** The key in `OPENUI_CLOUD_API_KEY` works as the Bearer token. `THESYS_API_KEY` is not set in `.env.local`; the script mapped the value in-process (no `@openuidev/server` package used, `.env.local` not edited). `@openuidev/server`'s `OpenUIClient` reads `THESYS_API_KEY`, so the rename the design doc lists is still owed before that package is used.
- The repaired text was byte-identical to the original valid reply, including the cut-off tail `Michael Fleischman, Tony Samp")])`. Those names appear elsewhere in the same generation, so the fixer completed content as well as syntax.
- `fixed_errors` listed only `incomplete`, although the `type-mismatch` was also repaired.

### Answer key: the real Python screens (decision 002)

Toolkit clone at commit `622899bf3c22ae4e3961e939b617001694156d44` (December 13, 2026), code unchanged. Read first: `README.md`, `wt/sources/lda/run_lda.py`, `lda_client.py`, `lda_parse.py`, `lda_hunts.py`.

**API host.** The client already points at the new host: `lda_client.py` sets `API = "https://lda.gov/api/v1"` (with `LEGACY_API = "https://lda.senate.gov/api/v1"` defined but not the default), so no option or edit was needed. One leftover: `lda_hunts.py` keeps `PRINT_URL = "https://lda.senate.gov/filings/public/filing/%s/print/"`, used only when a staged filing has no `filing_document_url`. In this run every output row carried the lda.gov URL from the API; a search of all staged and hunt files for `lda.senate.gov` found none. The port should point its fallback at lda.gov.

**Command** (wrapped by `scripts/phase0/mdl/answer-key.mjs`, run as `node --env-file=../../../.env.local answer-key.mjs`; the key reaches Python only through the environment, which `wt.graphdb._env.env` reads; the toolkit has no `.env`). Isolated mode `python3 -I` (Python 3.15.2), toolkit put on `sys.path` explicitly:

```
python3 -I -c 'import sys; sys.path.insert(0, "<toolkit>"); from wt.sources.lda.run_lda import main; sys.exit(main(["--filings","--f","filing_year=2026","--f","filing_specific_lobbying_issues=\"artificial intelligence\"","--page-size","25","--max-pages","200","--outdir","scripts/phase0/out/answer-key/","--job","filings_2026_quoted_ai"]))'
python3 -I -c 'import sys; sys.path.insert(0, "<toolkit>"); from wt.sources.lda.lda_hunts import main; sys.exit(main(["--filings",".../filings.csv","--activities",".../activities.csv","--foreign",".../foreign_and_affiliated.csv","--out","scripts/phase0/out/answer-key/hunts_2026_quoted_ai"]))'
```

Full commands with absolute paths are in `answer-key/run-log.json`.

**Runtime.** Staging 305.5 s (159 pages of 25 at the client's own 0.6 s pacing), exit 0. Hunts 0.96 s, exit 0.

**Staged** (`answer-key/filings_2026_quoted_ai/`): "staged 2731 distinct filings from 3959 of 3959 result rows (48699 activity rows, 6576 covered positions, 38 foreign or affiliated)". Not truncated. The 2,731 matches the de-duplicated count in the shared brief. `convictions.csv` is header-only (no conviction disclosures in this set). Files: `filings.csv`, `activities.csv`, `foreign_and_affiliated.csv`, `convictions.csv`, `search_log.csv`, `RUN_DIGEST.md`, sha256 manifest.

**Hunts** (`answer-key/hunts_2026_quoted_ai/`, one CSV each plus `RUN_DIGEST.md` and a manifest). All six ran; none NOT RUN.

| Hunt | Rows | Breakdown |
|---|---|---|
| peer_anomalies | 25 | |
| one_shot_whales | 0 | CSV is header-only |
| boilerplate | 1,371 | repeat 1,335, herd 26, mill 10 |
| slips | 193 | long_description 177, rare_field:covered_positions 8, rare_field:foreign_entities 6, rare_field:affiliated_organizations 2 |
| revolving_door | 2,104 | chamber 1,990, body_named 114 |
| foreign_principals | 20 | all `fara_check` pending |

Two real rows, copied from the CSVs:

- peer_anomalies: filing `1bd28579-d0e7-4a9b-88ea-c6beec623d7c`, INVARIANT LLC, Q3, client SECURE AI PROJECT, income 10000 against a group median of 80000 (n 23, score -4.88, direction low).
- foreign_principals: filing `0200656a-c22b-464c-a506-6fe1932e4dde`, client FANUC AMERICA CORPORATION, registrant DLA PIPER LLP (US), foreign entity FANUC CORPORATION, ownership 100.00, country JP. The same filing is a `slips` row ("foreign_entities empty on 34 of 36 filings" for DLA Piper) and is in the model test's record cache.

What did NOT RUN: nothing in the pipeline. Not done: the `--expect` known-answer probe (no planted answer was given), and `--fetch-only` (no raw cache saved, so a replay needs a new live pull).

### Cost of one reply (decision 007)

From gateway-reported `usage.cost` (`mdl-summary.md`), 15 replies per model:

| Model | Mean, all replies $ | Mean, first answer (requests 1-2) $ | Mean, tap (request 3) $ | Replies per $1 at the overall mean |
|---|---|---|---|---|
| anthropic/claude-sonnet-5.5 | 0.0547 | 0.0666 | 0.0699 | about 18 |
| openai/gpt-6-luna-fast | 0.0023 | 0.0032 | 0.0030 | about 430 |
| google/gemini-3.8-flash | 0.0164 | 0.0198 | 0.0230 | about 61 |

Input was 12,566 to 16,509 tokens for Sonnet and 7,573 to 11,097 for the others with a 15-record cache; a larger cache raises every figure roughly in proportion. Autofix adds a flat charge per repair (decision 004 cites $0.02; this run did not read a price from the response).

### Model test findings

1. **All three models write valid OpenUI Lang and stayed inside the cache.** 45 of 45 replies parsed valid (patches valid once merged), 0 record IDs outside the cache, 0 solid links whose filing does not name both ends, and all 9 no-records replies drew nothing. On this sample, reliability does not separate the models; speed, cost and map coverage do.
2. **Taps are not live with default reasoning.** Median tap (request 3) total: Luna 4.47 s, Sonnet 24.08 s, Gemini 27.15 s; first MapNode on a tap in run 3: Luna 2.51 s, Sonnet 11.81 s, Gemini 19.93 s. All three spent 1,100 to 2,700 reasoning tokens before writing. On these numbers Luna is the tap model; for first answers, Sonnet drew a full 12-node map every time, while Luna drew 2 nodes in 2 of its 6 first-answer replies. Lowering reasoning effort was not tested and is the obvious next check.
3. **Cost per reply** (gateway `usage.cost`, 15-record cache): Sonnet $0.0547, Gemini $0.0164, Luna $0.0023. A cap of $1 a day per guest is about 18 Sonnet replies or about 430 Luna replies.
4. **Decision 001's streaming merge must expect forward references.** In 8 of 9 edit patches the re-declared MapCanvas comes before the new nodes it lists, so the merge has to keep the old canvas until each new node and link line is complete, then add them one by one, as decision 001 already plans. OpenUI's own `mergeStatements` worked on every finished patch.
5. **Autofix works with the current key, but its context is limited to 8,000 characters.** The repair took 4.57 s, and a valid reply came back `already_valid` in 0.10 s at no charge. A turn that carries the record cache (21,787 chars here) is refused with 400, so the repair call must send the question only, or a trimmed history. The fixer also writes content: it restored truncated lobbyist names from elsewhere in the reply. A repaired reply must go through the same record check as any other, and `fix_summary` can under-report what changed (it listed `incomplete`, not the `type-mismatch` it also fixed).
6. **The toolkit already uses lda.gov**, and its pipeline runs unchanged in `python3 -I` in about 5 minutes for the 2026 AI set. The answer key is saved: six hunts, 3,713 rows in total. `one_shot_whales` returns 0 on this population, so a parity test for that hunt needs a population or fixture where it fires.
7. **Wording checks need more than a phrase list.** No reply said "lobbied for" or "against", but three wrote "lobbying for the first time" or "for a client", which are allowed uses.

## Tool design notes

From the two record-scenario runs. These become the agent's tool list.

### From B1 to B5, C and SJ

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

### From B6 to B12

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


## Follow-up, December 14, 2026: making a tap fast

Run after the summary above, at Tarik's request ("is there a way to make it fast on most models"). Scripts: `scripts/phase0/mdl/run.mjs` with `EFFORT=low`, and `scripts/phase0/mdl/tap.mjs`. Results: `scripts/phase0/out/mdl-results-effort-low.json`, `mdl-tap-speed.json`, `mdl-tap-speed-nodesOnly.json`. Spend: $0.80 + $0.99 + $0.26, from the gateway's reported cost.

**Step 1: thinking turned down** (`reasoning_effort: "low"`, the lowest value each model's catalog entry lists for Sonnet and Gemini). All five requests, three runs per model:

| Model | Valid | Median tap, total (was) | First answer: first map box / total | Nodes in first answers | Median cost per reply |
|---|---|---|---|---|---|
| claude-sonnet-5.5 | 14/15 | 13.4 s (24.1 s) | 1.4 s / 15.5 s | 12 every time | $0.050 |
| gemini-3.8-flash | 14/15 | 9.1 s (27.1 s) | 3.2 s / 13.3 s | 8 to 12 | $0.008 |
| gpt-6-luna-fast | 15/15 | 2.8 s (4.5 s) | 4.4 s / 5.0 s | 2 in 4 of 6 | $0.002 |

The two invalid replies were small structural slips, not invented records: Sonnet declared a node it never placed on the map (`orphaned`), and Gemini pointed to a card it never wrote (`unresolved`). Record IDs outside the cache: 0 of 45.

**Step 2: request changes, taps only** (54 taps: six setups, three each, per model). None made a tap meaningfully faster:
- Prompt caching worked (Sonnet read 12,935 cached tokens from the second call on) and cut Sonnet's tap cost by about a third, but not its time.
- Sending only the tapped node's 4 records instead of all 15 did not help; Gemini got slower.
- "At most 6 new nodes" cut Sonnet to 11.1 s, and one of its three replies came back invalid.
- Asking the gateway to sort providers by speed (`providerOptions.gateway.sort: "tps"`) made no difference.

**Why:** all three models write at about the same speed, 155 to 180 tokens a second. What differs is how much they write per tap: Sonnet about 2,100 tokens (about 20 new statements, panel included), Luna about 450 (about 6). Time is set by the amount written.

**Step 3: a nodes-only tap** ("output only the new MapNode and MapLink statements and the updated MapCanvas statement, at most 6 new nodes; do not write any panel statement"):

| Model | Valid | First new box | Total | New boxes per tap | Cost |
|---|---|---|---|---|---|
| claude-sonnet-5.5 | 3/3 | 5.1 s | 8.5 s | 6 | $0.045 |
| gemini-3.8-flash | 3/3 | 1.6 to 4.3 s | 3.0 to 7.1 s | 3 to 6 | $0.005 |
| gpt-6-luna-fast | 3/3 | 1.3 to 1.6 s | 2.0 to 2.5 s | 2 to 3 | $0.002 |

Sonnet still thinks for about 500 tokens before writing on a tap, even at `low`, which is its lowest setting; that is most of its 5 seconds. Record IDs outside the cache: 0 of 9.

**What it means.** A tap can be fast on most models if it writes less: thinking at `low`, and the tap writes only the new map boxes and lines. The side panel for the tapped node becomes its own request, which can start at the same moment, so it does not add to the wait for the map. That parallel panel request was not tested.

**Not tested:** the parallel panel request; whether the app could draw record-backed boxes itself before the model answers (a change to decision 001); taps on larger maps than this 15-record test; speed under many users at once.

## Summary

**What passed.** Part A: 10 of 10. Part B: B1, B4, B5, B6, B7, B8, B10, B12 pass; B11 passes with two screen cases to handle; B3 passes for Anthropic and Continental Strategy, and only partly for US AI. Part C: C1, C2, C3, C5 pass; C4 is deferred to the presentation-mode build. Added checks: the Senate join (100 of 100), the model test (45 of 45 replies valid, 0 record IDs outside the cache), A11 Autofix (works with the current key), and the answer key (the real Python ran unchanged and produced 3,713 lead rows across the six screens).

**What failed or only partly passed.**
- **B2 and B9, joining a company to its PAC.** No source links a lobbying client to an FEC committee by an identifier, so every join is a name match that a person must confirm. In B9 about two in three of these joins needed checking (15 ambiguous, 22 unconfirmed single matches, 19 with nothing found, among 58 client names), and at least 4 single matches were the wrong organization. Searching "ASCAP" collides with the Ambulatory Surgery Center Association's PAC.
- **Speed of a tap.** With default reasoning, the median tap took 24 s on Claude Sonnet 5.5 and 27 s on Gemini 3.8 Flash. GPT-6 Luna Fast took 4.5 s.

**What changed in the plan (proposed; each needs Tarik's yes before the PRD changes).**
1. **"The source did not answer" becomes its own state, separate from "no records found".** OpenFEC returned 422 (over 10 committee IDs), 504 (15 to 40 s timeouts) and 429 (the hourly limit, reached by one question). Each of these, untreated, would have shown as "none found" and broken rule 5. The screen says "could not check" and names the source.
2. **Counts come after cleaning.** Remove repeats by `filing_uuid` (lda.gov repeats a filing once per matching activity; the API's count overstates new AI registrations 2.3 times), and let amendments replace originals before any count, ranking or screen.
3. **Bills are matched by number, never by title alone.** Search several spellings ("S. 1367", "S.1367", the companion, the short title), then keep only filings whose text names the bill's own number. "NO FAKES" names four bills. A bill number in a filing carries no Congress number (H.R. 10550 was a 2024 digital-replica bill; in this Congress it is a military-nutrition bill), so a filing year also has to fit the bill's Congress.
4. **Amounts say what they are.** A filing's income or expenses covers every issue on it, so labels say "whole filing, all issues", and they say whether the figure is income (an outside firm) or expenses (an in-house team).
5. **Both sides of a donation are shown, labelled by who reported each.** A PAC's report and the campaign's report can disagree, or one can be late (AnthroPAC's payments to Padilla, Blumenthal and Schiff do not yet appear in their campaigns' reports).
6. **Appointed members are their own case.** Sen. Darline Graham (appointed July 14, 2026) has no FEC ID, so she shows "appointed; no campaign records", not $0.
7. **Heavy sources are cached ahead of time.** B2 alone needed about 500 OpenFEC calls (half the hourly limit). FEC data for the demo's committee and clients is fetched ahead of time and cached, as the PRD already plans for lobbying data.
8. **Autofix sends the question only.** Its limit is 8,000 characters before the generation, so the repair call leaves the records out, and a repaired reply goes through the same record check as any other, because the fixer also fills in content.
9. **The streaming map merge must expect forward references.** In 8 of 9 tap replies the map line names new nodes before they arrive.

Two smaller calls made by Claude:
- **B11's amended figure is caught by the kill check, not by changing the screen.** The toolkit's peer-anomaly kill check is "an amendment", so a figure later replaced by an amendment gets that lead dropped, with its reason. The port stays identical to the Python (decision 002), and the case goes into the parity tests.
- **A peer group too small to score shows "not enough peers (n=1)".** No score is shown for it.

**The demo case (Claude's suggestion).** The NO FAKES bills are a better thread than S. 1367 alone. S. 4591, the 2026 version, was reported by Senate Judiciary on June 24, 2026, so the map can show a bill that moved. The broadcast path from C1 is real and fully filed: S. 1367 to the U.S. Chamber of Commerce and former Speaker's chief of staff Jonathan Burks, and S. 1367 to Paramount Skydance and former White House legislative-affairs director Shuwanza Goff. B3's Anthropic, Continental Strategy and Alberto Martinez thread is also real, and it has prior press coverage for the "already reported?" check.

## Decisions for Tarik

Answered on December 14, 2026 ("do the recommendation"):
- **Rankings and PACs:** confirmed joins only (decision 011).
- **Subcontract amounts:** left out of totals by default, shown separately (decision 012).
- **Demo thread:** the NO FAKES bills, centred on S. 4591 (decision 013).
- **PRD changes:** applied as "Data rules from Phase 0" in `docs/PRD.md` (ten rules: the nine above, with company-to-PAC confirmation as its own rule), plus two new risks.

Also answered on December 14, 2026 ("do recommendation and continue"):
- **Model:** Sonnet 5.5 for first answers, Gemini 3.8 Flash for taps, both at low thinking (decision 014).
- **Taps:** the map branch first, the panel as its own request at the same time (decision 015).
- **PAC matches:** the near-match card shows the filings behind a suggestion; a person confirms every match (decision 016). Research: `scripts/phase0/out/results-pac.md`.

Nothing from Phase 0 is still open.

## Note, December 17, 2026: measurements on live records

Phase 1's live runs of the demo minute are written up in `docs/PHASE-1-RESULTS.md`. The rerun on December 17 ran against the built app and measured five taps: each map branch finished in 5.0 to 7.8 s (target under 8 s), the first new box took 2.7 to 4.0 s (target under 3 s, met once in four), and each panel finished 7.8 to 27.4 s after its branch (target: within a few seconds). The first answer took 46.0 s. The pass cost $0.91 by the AI Gateway's count, and the app's spend counter charged 75 cents. In the first pass on December 15, a first answer cost $0.2515 (trace cost figures), about 3.8 times the $0.0666 in "Cost of one reply" above, and a panel through the agent cost $0.0397, about 1.7 to 2 times the $0.0198 to $0.0230 a Gemini reply cost there.
