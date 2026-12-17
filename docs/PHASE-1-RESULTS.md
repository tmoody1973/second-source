# Phase 1 results: the demo path on live records

Dates: the first pass ran on December 15, 2026, the rerun on December 17. This document reports the rerun. The first pass is summarized at the end, with its sources corrected. Decision 015's "How we'll know" stays as written; the numbers are here.

## In one paragraph

The rerun ran the demo minute once against the built app, with real model calls, real lda.gov records and the Neon `dev` database. It measured all five taps. Each tap's map branch finished in under 8 s, but only one of the four taps that drew new boxes showed its first one in under 3 s, and every panel finished 7.8 to 27.4 s after its branch. The first answer took 46.0 s. The test reached the call sheet and then failed on its own check: its pattern for filing links did not accept `lda.senate.gov`, the host the app uses for LDA filings. So the Broadcast switch was not reached. The pass cost $0.91 by the AI Gateway's own count, and the app's spend counter charged 75 cents, which is within 20 percent. A second pass would have crossed the $1.25 limit, so none was run. No check ruled out a lead, so no lead dropped and none held. The test answered no person's step.

## What ran

- **Where.** `npx eve build && npm run build`, then `npx next start -p 3220` on Tarik's Mac, with the keys from `.env.local` and the Neon `dev` branch (hostname checked before the run, printed only as true or false). Because this is a built app, not `next dev`, no route compile time is in the numbers. The browser ran headless (no window on screen), at 1440 by 900. The run started at 10:07:52 UTC and ended at 10:11:14 UTC.
- **The test.** `tests/e2e/demo-path.spec.ts` at commit 79aaedf, run once with `DEMO_LIVE=1`. It taps boxes from the keyboard (move to the box, press Enter), so a box outside the visible part of the map can still be tapped. It gives up on a stuck step after 30 s and saves its numbers however the run ends. It never answers a step that needs a person: checks are shared by every investigation in the app, so a test click would record a judgement no person made. Only checks the code runs may settle a lead.
- **One change since the run.** After the run, the filing-link pattern in the spec was widened to accept `lda.senate.gov` (see "The call sheet"). That is the only difference between the spec that ran and the committed spec. The new pattern has not run live.
- **The question.** "Who started lobbying on the NO FAKES bills this year?" It was typed once, as the brief describes, and not changed. The call sheet's question was also typed as the brief gives it.
- **What happened, in order.**
  1. The first answer drew 12 boxes.
  2. The test tapped the firm Alpine Group Partners, then the bill S. 1367 (NO FAKES Act), then three more boxes: the Recording Industry Association of America, Chris Katopis and the American Bar Association. The map grew to 25 boxes.
  3. The test asked the call-sheet question. The call sheet appeared, and the test stopped at its first link.

## The five taps

Source: the test's results file. "Browser" times are marks taken in the page (`performance.now()`) from the moment the tap's request was sent; "first new box" is when the box count on the map first rose. "Server" times are the `done` event's own timings. "After branch" is the panel's done minus the branch's done, both browser marks. The tap and its panel are sent together (decision 015).

| Tap | Box | First new box (browser) | Branch done (browser / server) | Panel first statement (browser / server) | Panel done (browser / server) | Panel after branch |
|---|---|---|---|---|---|---|
| 1 | Alpine Group Partners (firm) | 3.19 s | 6.13 s / 6.12 s | 10.80 s / 10.79 s | 19.98 s / 19.97 s | 13.86 s |
| 2 | S. 1367 NO FAKES Act (bill) | 4.03 s | 7.78 s / 7.77 s | 10.53 s / 10.52 s | 35.18 s / 35.17 s | 27.40 s |
| 3 | Recording Industry Association of America | 2.71 s | 5.02 s / 5.01 s | 9.57 s / 9.56 s | 17.57 s / 17.56 s | 12.55 s |
| 4 | Chris Katopis (firm) | 3.46 s | 6.70 s / 6.70 s | 6.35 s / 6.35 s | 14.51 s / 14.51 s | 7.80 s |
| 5 | American Bar Association | no new box (the branch drew none) | 5.17 s / 5.16 s | 6.08 s / 6.07 s | 13.35 s / 13.34 s | 8.18 s |

## The numbers against each target

| What | Target | Measured (source) | Result |
|---|---|---|---|
| Tap: first new box | under 3 s (decision 014) | 2.71 to 4.03 s on the 4 taps that drew a box (browser marks) | missed on 3 of 4; met on tap 3 |
| Tap: whole map branch | under 8 s (decision 014) | 5.01 to 7.77 s (server timings) | met on all 5 |
| Panel after its branch | "within a few seconds" (decision 015) | 7.80 to 27.40 s after the branch was done (browser marks) | missed, by the plain reading of "a few seconds"; Tarik's call |
| Panel speed against 110 s | at least 45 s sooner (decision 020) | slowest panel 35.17 s (server timings) | met |
| Spend counter against the gateway | within about 20 percent (decision 020) | 75 cents counted, $0.907 by the gateway: 17 percent under | met |
| Invalid replies | 1 in 15 or fewer (decision 014) | 0 dropped statements and 0 dropped links in 12 replies (event stream) | met on 12 replies, fewer than the 15 decision 014 counts over |
| Repairs | none reaches the screen unrepaired (decision 014) | 0 repairs in 12 replies (event stream) | met on 12 replies |
| First answer: whole reply | none set | 46.02 s (server timings); first statements at 29.15 s | — |
| First answer: first boxes | 3 s, open for Tarik | 29.15 s (server timings) | missed; Tarik's open decision |
| Credit per investigation | inside decision 007's cap (decision 014) | not assessed: the run used one guest for two investigations | not checked |

"12 replies" are 2 first answers, 5 map branches and 5 panels. Each stream line was read: none was unreadable.

## Spend

- **AI Gateway (`GET /v1/credits`, total used):** $3.815653755 before the run, $4.72279228 after it, so **$0.9071** for this pass. The total was the same on December 15 after the first pass and on December 17 before this one, and it did not move in the 60 s before the run, so the whole delta is taken to be this pass.
- **The app's spend counter (`spend_daily`):** 75 cents, which is exactly 2 first answers at 25, 5 panels at 4 and 5 taps at 1 (`COST_CENTS` in `lib/limits/config.ts`). That is 17 percent under the gateway's figure.
- **Per reply:** not measured. The built app wrote no agent trace files, so the cost of each reply is not split out. A gateway reading taken every 45 s during the run went from $0.27 after the first answer to $0.79 at 10:11:00 (which already includes the call sheet's first answer), so the two first answers account for most of the cost. That split is approximate.

## Leads: what dropped, what held, and by which checks

A lead is something unusual the lobbying screens found; each comes with checks that could rule it out (rule 6). "Code-run" checks are answered by the app from the records. "Needs you" checks wait for a person.

- **Rule 6 held on all 6 lead cards shown.** On each card, the first heading under the lead's title is "Rule these out first", and the checks come after it (asserted by the test). As in mockup 02, the lead's name, its verdict and "What this rests on" come before that heading.
- **The six leads** (ids from the page, statuses from the database read after the run): two revolving-door leads (a lobbyist lists a past government post), `ba1b0df5` and `ebbcc9bd`, and four copy-and-paste-wording leads, `4ae073b1`, `2194f8fc`, `09d2ad50` and `430a0502`. All six are open.
- **Checks.** The server ran each lead's code check when it built the card. For each revolving-door lead, `rd_identity` returned "does not rule it out". Every other step needs a person: `rd_window` and `rd_permitted` on the revolving-door leads, and `bp_form` on the copy-and-paste leads. The test left all eight of those unanswered and had no code check left to run.
- **Dropped: none.** No check ruled out a lead. Of the 111 check results written in the three hours around the run, none was "rules it out" (database). Nothing was staged to make a lead drop.
- **Held: none.** No lead holds, because each one still has a step waiting for a person.
- **Lead boxes on the map: none.** Phase 1 draws leads only in the side panel ("0 leads" on the map's status line).

## The call sheet

The call sheet appeared as a table. The test failed on its first link, `https://lda.senate.gov/filings/public/filing/…/print/`, because its pattern accepted `lda.gov`, `fec.gov` and `congress.gov` but not `lda.senate.gov`, the host the app builds LDA links on (`PRINT_URL` in `lib/hunts/common.ts`). This was a fault in the test, not in the app. The page snapshot saved at the failure shows 8 rows in the table, each with at least one `lda.senate.gov` filing link. That was read from the snapshot after the run, not asserted by the test. The spec's pattern now accepts `lda.senate.gov`.

## Not present on the live records

- **S. 4591 as a box.** The bills on the map included S. 1367, one of the 2025 NO FAKES bills. The question was not changed to make S. 4591 appear.
- **A check dropping a lead.** None, as above.
- **A lead that holds.** None, as above.
- **A near-match card.** None in the six panels the test inspected (the first answer's and the five taps').

## Checked live

- The map appears (12 boxes).
- A bill's panel uses different components from a firm's (R7): the firm's had LeadCard, Ledger, Panel, StatTile and TextBlock; the bill's had Ledger, Panel, TextBlock and Timeline. Both lists were non-empty.
- Rule 6 on six lead cards.
- Five measured taps, with the counts of invalid replies and repairs.

## Not checked

- **The Broadcast switch** (same node count, panel re-drawn in the large variant). The run stopped at the call sheet.
- **Every call-sheet link, as an assertion.** It was seen in the failure snapshot only.
- **A dropped lead's display, and near matches staying two boxes (R14).** Neither occurred on these records.
- **The cost of each reply.**

On the recorded streams (the free fixture run), the test reaches rule 6, the five taps and Broadcast. The recorded streams have no bill box, no near match, no call sheet, no dropped lead and no lead that holds, so R7, R14, the call sheet and the dropped display have not run on recorded streams either.

## Known limits in Phase 1 (from the build ledger)

- **No solid sponsor, vote or PAC lines.** FEC, Congress.gov and Senate links are refused until each has its own structured check, so the map's solid lines are all LDA filings.
- **Old leads stay locked.** Leads raised before migration 0008 cannot have checks run until a fresh question raises them again.
- **Checks are app-wide.** A check run in one investigation changes that lead for everyone.
- **The first answer waits for its tools.** The first-answer prompt reads every tool result before writing anything, so the first box cannot arrive before the tools finish (28.8 s in Task 17; 29.15 s here).

## The first pass, December 15 (corrected)

The first pass ran on `next dev` on port 3218 and stopped after the first answer and one tap, when a mouse click could not reach a box outside the visible part of the map. Its numbers came from the `next dev` request log and the agent's trace files. Each request was the first hit on its route, so both figures may include route compile time:

- the tap's map branch took 8.9 s and its panel 111 s (dev log). "About 102 s after the branch" was computed from those two server durations, on the assumption that both requests started together.
- The first answer took 39.0 s (dev log). The trace shows the model starting to write at 19.4 s.
- The first answer cost $0.2515 and the firm panel, which then went through the agent, cost $0.0397 (gateway cost figures in the trace files). The tap was estimated at $0.005, the cost of a Gemini nodes-only tap in Phase 0 (`scripts/phase0/out/mdl-tap-speed-nodesOnly.json`, $0.0039 to $0.0059). The total was about $0.30.
- Against Phase 0's "Cost of one reply" table in `docs/SCENARIO-RESULTS.md`: a first answer there cost $0.0666 (Sonnet, requests 1 and 2), so $0.2515 is about 3.8 times that; a Gemini reply there cost $0.0198 to $0.0230, so $0.0397 is about 1.7 to 2 times that.
- Invalid replies and repairs were not counted from the event stream in that pass.
- One lead, a one-shot whale (`9decdb68`), held after its two code checks (`ow_span` run by the server, `ow_alias` run by the test) did not rule it out (database). The test answered no person's step in that pass, though the spec then allowed it; it no longer does.

Decision 020 came out of that pass: the tap's panel no longer goes through the agent, and the spend counter's prices were raised to match the gateway.
