# Phase 1 results: the demo path on live records

Date: December 15, 2026. Task 20 of the Phase 1 plan. Decision 015's "How we'll know" stays as written; the numbers are here.

## In one paragraph

One live pass of the demo minute ran against the real app, with real model calls, real lda.gov records and the Neon `dev` database. It got through the first answer and one tap, then stopped: the test could not click the second box, because the map had moved it out of view. The pass cost about $0.30, six times the brief's estimate, so a second pass would cross the task's $0.50 spending limit, and none was run. What did run missed every speed target it reached: the map branch took 8.9 s against 8 s, and its side panel took 110 s against "within a few seconds". Rule 6 held on every lead shown. One lead held, settled by code checks alone. No check dropped a lead. The call sheet, the Broadcast switch, the bill panel and the near-match card were not reached.

## What ran

- **Where.** `next dev` on port 3218 on Tarik's Mac, with the keys from `.env.local`, against the Neon `dev` branch (hostname checked before the run). The browser ran headless (no window on screen), at 1440 by 900.
- **The test.** `tests/e2e/demo-path.spec.ts`, run once with `DEMO_LIVE=1`. Without that setting it replays the recorded streams instead and spends nothing; it passes that way, through all eight beats (the recorded streams hold no call sheet, so that beat is noted, not checked).
- **The question.** "Who started lobbying on the NO FAKES bills this year?" It was typed once, as the brief describes, and not changed.
- **What happened, in order.**
  1. The first answer drew 8 boxes: three lobbying firms (Elite Strategic Services, Chris Katopis, Alpine Group Partners), the three organizations that hired them (Conservatives for Property Rights, the American Bar Association, the Recording Industry Association of America), and two bills, S. 1367 and H.R. 2794 (the 2025 NO FAKES bills). Every line on the map opens an lda.gov filing.
  2. The test opened the first-answer panel's lead and ran its one remaining code check (below).
  3. The test tapped the firm Elite Strategic Services. The map added 6 boxes, the most a tap may add: the lobbyist James Edwards and five more bills (S. 708 and H.R. 1574, the RESTORE Patent Rights Act; S. 1553 and H.R. 3160, the PREVAIL Act; S. 1546, PERA). The firm's panel came back with figures, filings and one lead.
  4. The test then tried to tap the bill S. 1367. After a tap the map zooms to the new branch, and S. 1367 sat outside the visible part of the map. A mouse click cannot land there, so the test waited until its 20-minute limit and failed. A person would scroll the map first. The test now taps boxes from the keyboard (move to the box, press Enter), which reaches every box wherever it sits.

## The numbers against each target

Where the numbers come from: the dev server's request log, and the agent's own trace files (`.eve/traces`), which record each model step and tool call with its time and cost. The browser-side timings for this pass were lost, because the test wrote them only at the end and the run never got there. The test now writes them however the run ends.

| What | Target | Measured | Result |
|---|---|---|---|
| Tap: first new box on screen | under 3 s (decision 014) | not measured (browser timings lost) | not known |
| Tap: whole map branch | under 8 s (decision 014) | 8.9 s, one tap (server, start to end of the reply) | missed |
| Tap: panel arrives after its branch | within a few seconds (decision 015) | about 102 s later (panel took 110 to 111 s) | missed |
| First answer: whole reply | none set; the 3 s first-answer gap is open for Tarik | 39.0 s (server) | — |
| First answer: first boxes | 3 s (open for Tarik) | about 20 s at the earliest (trace: the model starts writing only after its last tool call, 19.4 s in) | missed |
| Invalid replies | 1 in 15 or fewer (decision 014) | none shown on screen after the first answer and one tap (see below) | met, on 3 replies |
| Repairs | none reaches the screen unrepaired | no repair notice on screen | met, on 3 replies |
| Spend per investigation | inside decision 007's cap | $0.30 real; the app counted $0.07 | see "Spend" |

Five taps were to be measured (ruling 4). One was.

**Invalid replies, as far as the screen showed.** After the firm tap, the map's status line read "Map · 14 nodes · 0 leads" with no "lines not drawn", "boxes not drawn" or "parts of the reply not shown" counts. The firm's panel showed no "Could not show this item" notice. The first-answer panel had already been replaced, so its notices were not kept. These are three replies (the first answer, the tap and the firm panel), not the 15 decision 014 counts over.

**Why the panel took 110 s.** The trace shows the panel request ran three Gemini steps. In between, it called `search_lobbying` (3.8 s) and `run_hunts` (27.4 s, the lobbying screens re-run over the firm's 33 filings), and it waited 17 s with no recorded step. The last step wrote about 2,000 tokens in 40.5 s. A tap's map branch goes straight to the model (decision 015). The panel goes through the agent, which fetches and re-hunts the records before writing.

## Spend

Real cost, from the AI Gateway figures in the trace files:

- First answer (Claude Sonnet 5.5, three steps, 165,827 input tokens): **$0.2515**. Most of it is the second step reading the `search_lobbying` results (74,693 input tokens, $0.175).
- Firm panel (Gemini 3.8 Flash, three steps, 59,435 input tokens): **$0.0397**.
- Firm tap (Gemini, direct to the gateway, not traced): about **$0.005**, estimated from Phase 0's tap cost.
- **Total: about $0.30.** The brief estimated $0.15 for the whole pass.

The app's own spending counter (decision 007, `lib/limits/config.ts`) charged 7 cents for the same replies (5 for the first answer, 1 for the tap, 1 for the panel). Those prices come from Phase 0, when a first answer cost $0.05 and a panel $0.008. On today's records a first answer costs about five times that and a panel about five times that, so **the daily caps count about a quarter of real spend**. The $25 a day ceiling for all guests would let through about $100 to $125. This is reported, not fixed; the caps are Tarik's numbers.

A full pass of the demo minute at these prices: two first answers (the question and the call sheet), six taps with panels and one more panel for Broadcast, about $0.75 to $0.80.

## Leads: what dropped, what held, and by which checks

A lead is something unusual the lobbying screens found; each comes with checks that could rule it out (rule 6). "Code-settled" means the app answers the check from the records. "Needs you" means a person reads the records and answers.

- **Rule 6 held on every lead shown.** On each lead card in the first-answer panel and in the firm's panel, the first heading under the lead's title is "Rule these out first", and the checks come after it. As in mockup 02, the lead's name, its verdict and "What this rests on" come before that heading. The test reads "its first visible text" as "the first heading of the lead's body", and the controller should confirm that reading.
- **Raised.** The first answer and the firm panel together raised 57 leads in this investigation: 40 revolving-door (a lobbyist lists a past government post), 11 slip (one activity description much longer than the filer's usual), 3 copy-and-paste wording, 2 spending far outside the filer's normal, 1 one-shot whale (a client in one filing with an unusually large amount).
- **Held: one lead.** The one-shot-whale lead: "This client appears in 1 filing, $50,000 in total income, at the 85.7 percentile of client totals." It has two code checks. The server ran the first (`ow_span`) when it built the lead card; the test tapped "Run check" on the second (`ow_alias`). Neither ruled it out, so it holds: "Holds: no check ruled it out". No person answered anything to get there, and the test answered no "Needs you" step in this pass.
- **Dropped: none.** No code-settled check dropped a lead on this demo thread. Of the 49 check results written during the run, 21 were "does not rule it out", 28 "needs you" and none "rules it out". The firm's lead ("The fourth quarter 2025 filing shows income of $100,000, 4.545 times this filer's median of $22,000 across 5 filings") passed its year-to-date check (`pa_ytd`) and its amendment check (`pa_amend`), and waits on a person for the merger check (`pa_merge`). Nothing was staged to make a lead drop.
- **Lead boxes on the map: none.** Phase 1 draws leads only in the side panel ("0 leads" on the map's status line), so "a dropped lead stays on the map" can only be checked as "stays on screen". It was not reached.

## Not present on the live records

- **S. 4591 as a box.** The first answer drew the 2025 NO FAKES bills, S. 1367 and H.R. 2794, not the 2026 bill S. 4591 that decision 013 centres on. The question was not changed to make it appear.
- **A code-settled check dropping a lead.** None, as above.
- **A near-match card.** None in the firm's panel. Whether the first-answer panel held one was not kept.

## Not checked

The pass ended before these beats, so none was run live:

- A bill's panel using different components from a firm's (R7). The firm's panel components were recorded only in the lost browser log.
- Four of the five measured taps, and so every per-tap average.
- The time to the first new box on screen after a tap.
- The call sheet, and whether every row links an lda.gov, fec.gov or congress.gov filing.
- The Broadcast switch: same node count, panel re-drawn in the large variant.
- Near-match names staying two boxes (R14).
- A lead holding after a person answers its "Needs you" steps.

All of these pass on the recorded streams, which shows the test can find them, not that the live app does them.

## Known limits in Phase 1 (from the build ledger)

- **No solid sponsor, vote or PAC lines.** FEC, Congress.gov and Senate links are refused until each has its own structured check, so the map's solid lines are all lda.gov filings.
- **Old leads stay locked.** Leads raised before migration 0008 cannot have checks run until a fresh question raises them again.
- **Checks are app-wide.** A check run in one investigation changes that lead for everyone. The whale lead's "holds" above is now its state on `dev`.
- **The first answer waits for its tools.** The first-answer prompt reads every tool result before writing anything, so the first box cannot arrive before the tools finish (28.8 s in Task 17, about 20 s here).

## What it would take to finish

One more full pass, at about $0.75 to $0.80, needs the task's spending limit raised to about $1.10 or more. The test is ready for it: it taps from the keyboard, gives up on a stuck step after 30 s instead of 20 minutes, and saves its numbers however it ends. Whether to spend that, or to first make the panel request cheaper and faster (decision 015 names option C if the panel turns out slow), is Tarik's call.
