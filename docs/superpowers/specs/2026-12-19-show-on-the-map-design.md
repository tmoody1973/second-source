# "Show on the map": design

Date: 2026-12-19. Author: Claude (controller). Approved by Tarik on 2026-12-19 ("write the short design ... and have the builder plan and build it, with the subtitle wording fix included", local only, no push or deploy).

## Intent

Tarik searches a topic (for example "guns"), picks a bill, and can walk through five screens about who lobbied on it. He wants the same thing he gets when he asks a question: the full map, every solid line a filed form, with the side panel and taps. Today the walkthrough ends with "Search the records yourself", which sends him to the ask box to press Submit and wait for the model (about $0.30 to $0.50 and a minute or more).

Why now: judges meet the topic search first. The map is the product. A path that reaches the map from a topic without a model call is cheaper to run and easier to try.

## Goals

- From the topic picker and from the walkthrough, one press ("Show on the map") opens the workspace and draws the bill's map.
- The map is drawn by the app from the filings. No model call, no Monid call. Model cost: $0.
- Side panel opens with the bill card (as a bill question does today). Taps on boxes work as they do now.
- The run is saved like any investigation; reopening it replays records and makes no calls (rule 7).
- Fix the picker subtitle wording (below), a wording-only change.

## Non-goals and anti-goals

- No change to the committee board, `/api/learn/*`, `/api/tap`, or the model path for typed questions.
- Not a replacement for asking a question. The model's map may pick different firms than the app's ranking; that is accepted.
- Anti-goal: any map line that is not one filed form; any "no records found" when lda.gov did not answer; two runs or two charges from one press.

## Existing pieces this reuses (read, not yet run for this purpose)

- `recordsMap` / `fromRecords` / `completeMap` in `lib/ask/run.ts`: today the fallback when the model could not answer. It ranks a bill's filings (`rankForMap`, `MAP_ORG_CAP` 14), draws boxes and lines through the same checks as model statements, and says how many were drawn and how many were not.
- `billStages` / `streamCard` (`lib/bill/load.ts`, `lib/ask/card-stream.ts`): the bill card and the full count of filings naming the bill, through the record cache. The walkthrough has just filled that cache for the same bill.
- `committeeAsk` in `lib/ask/committee-board-run.ts`: the precedent for a branch inside `ask()` that makes no model call and counts one reply on the person's allowance.
- `/?q=` in `components/workspace/Workspace.tsx` (`useQuestionParam`) and `lib/workspace/use-investigation.ts` (swaps the URL to `?i=<id>` when a run starts).

## Approaches considered

| | What | Cost | Verdict |
|---|---|---|---|
| A | A no-model branch of `ask()` that draws the map from the filings; "Show on the map" buttons open it | No model spend; lda.gov reads mostly cached; touches `ask()` | Chosen |
| B | Change "Search the records yourself" to auto-run the full model answer | $0.30 to $0.50 per click, slow, drains Gateway credit if judges click | Rejected |
| C | Leave as is | none | Rejected: Tarik asked for the map |

## Design (A)

1. **Request.** `POST /api/ask` accepts an optional `bill` (`s1367-119` form, the same shape `/api/learn/bill` takes), only with `kind: "first_answer"`. The server checks the Congress is in `LOADED_FROM`..current, exactly as `handleLearnBill` does, before anything is charged.
2. **Server branch.** New `lib/ask/bill-map-run.ts`, `billMapAsk(body, deps, known)`, called in `ask()` right after `committeeAsk`. Returns null when `body.bill` is absent, so every existing path is unchanged. When present: no model session, no `reserveCents` for a model. It counts one reply on the person's allowance and network row (the same counting the board does) and gives it back if nothing could be started.
3. **Drawing.** It sends the bill card, waits for the full count (bounded like the model-failed path, and by the person leaving), then draws through the existing records-map code. The activity row says the map was drawn from the filings by the app and no model was asked, in wording that passes the wording checks.
4. **Honest states.** Count found none: "no records found" and nothing drawn. lda.gov busy, late or partial: "could not check" / "not counted", never a chart and never "no records". Records that drew no box: "nothing drawn". More firms than the cap: "shown N of M" (the existing ranked event).
5. **Entry points.** (a) a second button on each picker card, "Show on the map", beside "Walk through"; (b) a button on the walkthrough's last screen for a bill story, beside "Search the records yourself". From `/learn` the button goes to `/?bill=<id>`. Inside the workspace's own walkthrough dialog it closes the dialog and runs in place.
6. **Arrival.** `/?bill=<id>` starts one run on arrival (the person already pressed a button) under the same per-person limits, once only (React double-mount safe), then the URL swaps to `?i=<id>` so a reload opens the saved map instead of running again.
7. **Subtitle.** Picker subtitle becomes "Bills from the 117th Congress onward whose titles hold these words: guns." (the "or are close to them in meaning" clause and the rest unchanged). The old "Congress on whose titles" reads as broken next to cards from the 118th and 119th.

## Left to the builder (log each as a ruling in the ledger)

- Which `ChargeKind` the allowance count uses, and whether an uncached bill's live read needs its own hourly slot (the board has 10 an hour). Default: no new cap unless the walkthrough route's `paid` gate leaves lda.gov unprotected; say what was chosen and why.
- Whether to extract the records-map code from `lib/ask/run.ts` into a shared file or call it in place. Existing behavior of the model-failed path must not change; its tests stay green.
- Exact button styling inside the existing brutalist design (44 px targets, 4.5:1 contrast).

## Product rules that bind this work

CLAUDE.md rules 1 to 8, no banned phrases (received money, donated by, influence, lobbied for, lobbied against, on behalf of the hearing, bought, paid off, owned by, controls), and the trust boundary: nothing a model wrote reaches a map statement here, because no model runs.

## How we will know it is right

- Unit tests (recorded filings, no network): charge once, refund on nothing started, forged or out-of-range bill refused uncharged, honest empty, busy and late states, one run per press.
- E2E: topic search, pick a bill, press "Show on the map", boxes and lines appear, a line's square opens an lda.gov form URL, reload reopens the saved map with no calls, phone width 390 px reads.
- One local live run with the real lda.gov and Congress.gov keys against the dev database (no model spend), reported with timings and call counts.
- Full unit, e2e, tsc and eslint pass.
