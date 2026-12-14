# Phase 0: scenario testing before building

The product is only as good as what the public records actually return. Before any screen is built, run every scenario below against the live services and write down what came back.

**Gate:** no application code until `docs/SCENARIO-RESULTS.md` exists and Tarik has read it.

## How to run it

1. Fill in `.env.local` from `.env.example`.
2. Run `node --env-file=.env.local scripts/scenarios.mjs`. This covers Part A.
3. For Part B and Part C, write small throwaway scripts or use the service explorers. Keep the scripts in `scripts/phase0/` so the requests can be repeated.
4. Record every result in `docs/SCENARIO-RESULTS.md` using the template at the end of this file.

`scripts/scenarios.mjs` has never been run. Only its lda.gov filters were confirmed earlier. Where a call fails, check the service's documentation, fix the script, and note the change.

## Part A: does each source answer?

| ID | Check | Passes if |
| --- | --- | --- |
| A1 | lda.gov: 2026 filings that mention artificial intelligence | A count above zero. On December 12, 2026 it was 3,987 |
| A2 | lda.gov: the same, new registrations only | A count above zero and below A1. It was 290 |
| A3 | lda.gov: past government jobs on those filings | At least one lobbyist with a non-empty covered position |
| A4 | lda.gov: lobbyists' own donation reports | A 200 response with rows. This failed once with a server error |
| A5 | lda.gov: an unknown filter is ignored | The count equals the unfiltered count, which proves you must check counts |
| A6 | OpenFEC: search committees by name | A 200 response with at least one committee |
| A7 | Congress.gov: list bills in the current Congress | A 200 response with bills |
| A8 | Congress.gov: one member record | A 200 response; note whether a portrait link and committee assignments are present |
| A9 | GovInfo: list collections | A 200 response |
| A10 | Exa: one search | A 200 response with results |

## Part B: the questions people will actually ask

For each one, find the answer by hand from the sources first, then note which calls it took. That list of calls becomes the agent's tool design.

| ID | Person | Question | Passes if |
| --- | --- | --- | --- |
| B1 | Reporter | Who started lobbying on AI bills this year? | A de-duplicated list of new clients with registrant and date |
| B2 | Reporter | Did any new AI lobbying clients or their PACs donate to members of the committee handling the bill? | Donations matched to named members, or a clear "none found" |
| B3 | Reporter | Find a connection that has already been reported in the press | The records reach the same connection without being told the answer |
| B4 | Reporter | Ask about a company with no lobbying or donations | "No records found" and no links |
| B5 | Reporter | Has this connection already been reported? | Prior coverage with outlet, date and link, marked as web results, or "none found" |
| B6 | Student | How did this bill move, and who was involved? | A dated timeline with sponsors and committee |
| B7 | Student | What does a lobbying report contain? | One real filing broken into readable parts |
| B8 | Advocacy staffer | Who is lobbying on this bill? | Organizations with spend by quarter, labelled "lobbied on" |
| B9 | Advocacy staffer | Which committee members took the least from this set of companies? | A ranked list with the totals behind it |
| B10 | Company | What do our own filings and donations show? | A complete profile for one named company |
| B11 | Company | How does our lobbying spend compare with peers? | A defensible peer group and a comparison |
| B12 | Company | Do our lobbyists' donation reports match what campaigns reported? | Matched and unmatched rows side by side |

Pick real names for these. Use companies that appeared in the December 12 registrations, such as Character.AI, Paramount Skydance, ASCAP, RadNet or Fanuc America, and one AI bill that has a committee referral.

### Things to measure while running Part B

- **Joining records.** How do you get from a lobbying client to its PAC in FEC data? There is no shared identifier. Record how often a name match is ambiguous. This decides how often the near-match screen appears.
- **Latency.** Time each call. Anything over about three seconds needs caching or a loading state in the design.
- **Rate limits.** Count calls per question against 120 a minute for lda.gov and the FEC and Congress limits.
- **Gaps.** Senate votes, bill positions, and anything else a question needed and no source had.

## Part C: the broadcast scenario

A network such as CNN runs a 90-second live segment from a studio touch wall. A producer builds a map in the afternoon: one bill, its largest lobbying clients, and the former staffers now lobbying on it. On air, the anchor taps through that path while talking.

You cannot test the wall, but you can test what it depends on:

| ID | Check | Passes if |
| --- | --- | --- |
| C1 | Build the producer's map by hand from real records | A path of four to six nodes where every link has a filing |
| C2 | Every link on that path is a filed record, none inferred | Yes, or the inferred ones are listed and excluded |
| C3 | The whole path can be saved and replayed with no live calls | The saved records alone are enough to redraw every step |
| C4 | Each step can be read from across a room | Checked later against the presentation mockup at 1920 by 1080 |
| C5 | Nothing on the path states motive | Every label is a record type and a date or amount |

## Results template

Use this for every scenario in `docs/SCENARIO-RESULTS.md`:

```
### B2: Did any new AI lobbying clients or their PACs donate to committee members?
Date run:
Requests: (exact URLs, keys removed)
What came back: (counts, and one or two real rows)
Result: pass / fail / partial
What it means for the design:
Change proposed to the PRD, if any:
```

End the file with a short summary: what passed, what failed, what changed in the plan, and what you need Tarik to decide.
