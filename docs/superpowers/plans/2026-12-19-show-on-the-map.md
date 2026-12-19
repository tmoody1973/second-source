# "Show on the map" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From the topic picker or the walkthrough, one press draws the bill's full map in the workspace, built by the app from the filings, with no model call.

**Architecture:** A new no-model branch in `ask()` (`lib/ask/bill-map-run.ts`, beside the committee board's) takes an optional `bill` on a first answer, counts one reply, sends the bill card, waits for the filing count, and draws through the existing records-map code. Two buttons and a `/?bill=` arrival start it.

**Tech Stack:** Next.js 16, React 19, TypeScript strict, vitest (PGlite), Playwright, OpenUI streams.

**Spec:** `docs/superpowers/specs/2026-12-19-show-on-the-map-design.md` (read it first; it is the authority).

## Global Constraints

- No model call and no Monid call on this path. Every map statement is built by the app (trust boundary: never give model output to a map statement).
- CLAUDE.md product rules 1 to 8 hold. "Lobbied on", never "for/against". Banned phrases: received money, donated by, influence, lobbied for, lobbied against, on behalf of the hearing, bought, paid off, owned by, controls. No total across the three channels.
- "No records found" only when the count answered with nothing; busy, late or partial is "could not check" / "not counted", never a chart.
- Congress range `LOADED_FROM` (117) to current, checked before anything is charged, as `handleLearnBill` does.
- Existing paths unchanged: the committee board, typed questions, `/api/learn/*`, `/api/tap`, panels. Existing tests stay green.
- Local commits only. No push, no deploy. DB work on Neon dev only. Never commit `.env.local` or a key.
- New code in new files where possible; files under 400 lines. Tests use recorded filings, never the network.
- 44 px targets and 4.5:1 text contrast; real buttons and links; brutalist style from `docs/design/DESIGN.md`.

## Review Focus

1. A bill whose count found no filings: "no records found", nothing drawn, no boxes. (Task 3)
2. lda.gov busy, late or partial count: "could not check" / "not counted", never a chart or "no records". (Task 3)
3. Page reload or React double-mount must not start a second run or charge twice; the URL swaps to `?i=<id>`. (Task 4)
4. Person at their allowance: plain limit notice, nothing drawn, nothing charged twice. (Task 3)
5. Forged or out-of-range `bill`, or `bill` with `kind: "panel"`: refused with a plain line, nothing charged. (Tasks 2, 3)

---

### Task 1: Picker subtitle wording

**Files:**
- Modify: `components/learn/TopicPicker.tsx:59`
- Test: the existing TopicPicker test under `tests/unit/` (find it with `rg -l "TopicPicker" tests`).

**Interfaces:** Consumes `ordinal(LOADED_FROM)`, `listWords(answer.words)`. Produces nothing new.

- [ ] **Step 1: Failing test.** Assert the subtitle contains `Bills from the 117th Congress onward whose titles hold these words: guns.` and does not contain `Congress on whose`. Also assert the meaning variant reads `…onward whose titles hold these words or are close to them in meaning: guns.`
- [ ] **Step 2: Run, confirm FAIL.** `npx vitest run <that file>`
- [ ] **Step 3: Implement.** Change only the sentence at line 59: "Congress on whose titles" becomes "Congress onward whose titles". Keep the rest of the sentence.
- [ ] **Step 4: Run, confirm PASS; tsc and eslint clean.**
- [ ] **Step 5: Commit.** Include this plan and the spec in this first commit (`git add docs/superpowers/specs/2026-12-19-show-on-the-map-design.md docs/superpowers/plans/2026-12-19-show-on-the-map.md`), message `fix: picker subtitle says "onward", not "on whose"`.

### Task 2: Request shape for a bill map

**Files:**
- Modify: `lib/ask/body.ts` (`shape`, `askBody.superRefine`)
- Test: the existing body test (`rg -l "parseBody" tests`)

**Interfaces:**
- Produces: `AskBody.bill?: string` matching `/^[a-z]+\d+-\d+$/`; `parseBody` rejects `bill` unless `kind === "first_answer"` with message `bill: only with a first answer`.
- Produces: `billMapRef(body: AskBody, today: string): BillRef | null` in a new `lib/ask/bill-map-ref.ts`: parses with `parseBillId` from `lib/sources/lda`, returns null when absent, malformed, or its Congress is outside `LOADED_FROM`..`currentCongress(today)`.

- [ ] **Step 1: Failing tests.** `parseBody` accepts `{kind:"first_answer", person, question, bill:"hr2698-119"}`; rejects `bill` with `kind:"panel"`; rejects `bill:"drop table"`. `billMapRef` returns a ref for `s1367-119`, null for `hr1-116`, null for a Congress past the current one, null for junk.
- [ ] **Step 2: Run, FAIL.**
- [ ] **Step 3: Implement** the optional field, the refine, and `billMapRef`. Reuse the range check `handleLearnBill` uses (`lib/learn/handler.ts`); do not copy a second definition of the range if one can be imported.
- [ ] **Step 4: Run, PASS.** Commit `feat: ask body takes an optional bill for a bill map`.

### Task 3: The server branch that draws the map

**Files:**
- Create: `lib/ask/bill-map-run.ts`
- Modify: `lib/ask/run.ts` (one call after `committeeAsk` in `ask()`; export or extract the records-map code only as needed)
- Test: `tests/unit/ask/bill-map-run.test.ts` (new; follow the committee board run tests for the harness: PGlite, recorded reads, fake clock)

**Interfaces:**
- Consumes: `committeeAsk(body, deps, known): Promise<AskStart | null>` as the pattern; `charge`/`settle` from `lib/limits/spend`; `deps.billStages(nodeId)` (`CardStages`); `streamCard`; `fromRecords`/`recordsMap`/`completeMap` and `RECORDS_WAIT_MS` in `lib/ask/run.ts`; `createInvestigation`, `saveTurn` from `lib/ask/persist` and `turn-end`; `billMapRef` (Task 2).
- Produces: `billMapAsk(body: AskBody, deps: AskDeps, known: readonly string[]): Promise<AskStart | null>`; null when `body.bill` is absent.

- [ ] **Step 1: Failing tests** (names are the contract):
  - `draws boxes and lines from the filings with no model call` (the fake `session` throws if called; boxes carry `client:` ids; each solid line's record is an lda.gov filing).
  - `counts one reply and no model cents`.
  - `a count that found no filings says no records found and draws nothing`.
  - `a busy, late or partial count says could not check, never no records, and draws no chart`.
  - `gives the reply back when nothing could be started` (bill record `could_not_check` before any card).
  - `refuses a forged or out-of-range bill with a plain line and charges nothing`.
  - `a person at their allowance gets the limit notice and nothing is drawn`.
  - `saves the investigation; reopening it replays with no source calls`.
  - `shown N of M when the filings name more firms than the cap`.
  - `no text the run sends contains a banned phrase` (use the wording checks the model path's tests use).
- [ ] **Step 2: Run, FAIL.**
- [ ] **Step 3: Implement `billMapAsk`** in the new file and add the single call in `ask()` after `committeeAsk`. Order inside: validate (`billMapRef`) before any charge; charge one reply on the allowance and network row with no model reserve (choose the `ChargeKind`; log a ruling); create the investigation (title from `body.question`, else `Who lobbied on <label>?`); stream the card, wait for the uncapped count bounded by `RECORDS_WAIT_MS` and by `deps.signal`; draw through the records-map code with a `records_map` activity whose detail says the map was drawn from the filings by the app and no model was asked; end with `done`. Refund (`settle` with `refundReply: true`) when nothing could be started. If extracting from `run.ts`, behavior of the model-failed path must not change.
- [ ] **Step 4: Run the new tests and the whole `tests/unit/ask` folder, PASS.** tsc, eslint clean.
- [ ] **Step 5: Commit** `feat: draw a bill's map from its filings with no model call`.

### Task 4: Buttons and arrival

**Files:**
- Modify: `components/learn/TopicPicker.tsx` (second button per card), `components/learn/screens.tsx` (last screen, beside `story.search`), `components/workspace/Workspace.tsx` (read `?bill=`, start once), `lib/workspace/use-investigation.ts` (send `bill`; drop `bill` from the URL when a run starts, as it drops `q`), the ask client that builds the request body (`rg -n "first_answer" lib/workspace components`).
- Test: component tests next to the existing TopicPicker/Walkthrough tests; a Workspace test for the single start.

**Interfaces:**
- Consumes: the bill id the picker already has (`TopicBill.id`, `"s1367-119"`) and the walkthrough story's bill (`LearnStory.bill`); `searchQuestion` text for the investigation title.
- Produces: link/button label `Show on the map` with accessible name `Show <label> on the map`; destination `/?bill=<id>`; inside the workspace walkthrough dialog (`onClose` set) it closes the dialog and runs in place.

- [ ] **Step 1: Failing tests:** picker renders one "Show on the map" per card and its href is `/?bill=<id>`; the last screen shows it for a bill story and not for a map-derived story or when the story has no bill; Workspace with `?bill=hr2698-119` sends exactly one ask with `bill` and no model-path fields, and a re-render or second mount does not send another; after the run starts the URL has `i=` and no `bill=`; the person-switch and other controls unchanged.
- [ ] **Step 2: Run, FAIL.**
- [ ] **Step 3: Implement.** Reuse the existing secondary-button class from the picker; keep 44 px targets. Guard the arrival run with a ref keyed on the bill id.
- [ ] **Step 4: Run unit tests for `components` and `workspace`, PASS.** tsc, eslint.
- [ ] **Step 5: Commit** `feat: Show on the map buttons and /?bill= arrival`.

### Task 5: End to end, real browser, live check, decision

**Files:**
- Create: `tests/e2e/show-on-the-map.spec.ts`; `docs/decisions/069-show-on-the-map.md`
- Modify: README paragraph (one or two sentences, no unverified claims); ledger `.superpowers/sdd/2026-12-18-committee-board/progress.md` is not this plan's ledger: use this plan's own workspace ledger.

- [ ] **Step 1: E2E** (follow `committee-board.spec.ts` for data): topic search, pick a bill, press "Show on the map", boxes and lines draw, a line's square has an lda.gov form URL, the activity row says drawn from the filings with no model, reload reopens the saved map. Run at 1280 px and 390 px.
- [ ] **Step 2: Real browser look** at 1280 and 390 px with screenshots viewed; report what you saw, including a bill with few or no filings.
- [ ] **Step 3: One local live run** with the real lda.gov and Congress.gov keys from `.env.local` against the dev database (no model): report timings, the count of source calls, and the map's box count. Do not print keys.
- [ ] **Step 4: Decision 069** in plain English per the format in the user's global CLAUDE.md (Decision, Why now, Options A/B/C, What we chose, What we gave up, How we will know; leave "What actually happened" blank).
- [ ] **Step 5: Full unit, e2e, tsc, eslint at low machine load. Commit** `feat: Show on the map end to end, decision 069`.
