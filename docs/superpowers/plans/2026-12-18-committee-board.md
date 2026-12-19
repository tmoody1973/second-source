# Committee board Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A person asks "Which Senate Banking members appear in Anthropic's money records?" (or opens the saved example) and gets a server-drawn map and a board of three separate record channels per member, every figure opening its filing.

**Architecture:** The data layer (`committeeMoney`, `lib/money/*`) is done. New: record checks for FEC, a roster-backed committee box, a PAC near match with a person's confirmation, a pure `committeeBoard()` builder feeding a server-only OpenUI component, a server-drawn map, a no-model request path, a cache and limits, and a saved example.

**Tech Stack:** Next.js 16, React 19, TypeScript strict, `@openuidev/react-lang` / `lang-core`, zod, drizzle + Neon (dev branch only), vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-committee-board-design.md` (approved by Tarik, Dec 18). Read it, `CLAUDE.md`, `docs/design/DESIGN.md` and all ten mockups in `docs/design/mockups/` before Task 6.

## Global Constraints

- Product rules 1 to 8 in `CLAUDE.md`, verbatim force. In particular: a solid line is one filed record (1); no name-only merges, a company's PAC is a near match a person confirms (3); records and dates only, never "received money from", "donated by", "influence", "lobbied for" (4); "no records found" only when a source answered, else "could not check" (5); replays make no calls (7); no invented data (8).
- **No total across the three channels exists anywhere**: not in props, not on screen, not in tests' expected values.
- Migrations and database writes go to the Neon **dev** branch only (host prefix `ep-noisy-bar-awak3h5y`). Never Neon `main`, never the `production` branch, without Tarik's approval in that message.
- No deploys. No model calls and no Monid calls in tests or in the board path. Live FEC/lda.gov reads only in explicitly named steps, within 60 FEC calls a minute and 1,000 an hour (decision 054).
- Never print or commit keys (`node scripts/check-no-keys.mjs` prints nothing before every commit). Docs-first: look up library APIs with Context7 before using them, state the ids in the report.
- Design tokens and shape: `docs/design/DESIGN.md` (square corners, 2px bone borders, Space Mono numbers, one coral accent, real `table`/`button`/`a`, 44px targets, 4.5:1 contrast).
- Commit `type: description`, end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. No `git stash`. Implementers never dispatch subagents.
- Decision documents in `docs/decisions/NNN-*.md` (next numbers: 055 onward), format as 053, "What actually happened" left blank.

## Review Focus

1. A channel that was `could_not_check` must never render as "no records found" or as `$0` (a test per channel).
2. Every string the board, map and prompts can produce passes a banned-wording scan: `received money`, `donated by`, `influence`, `lobbied for`, `lobbied against`, `on behalf of the hearing`.
3. An unconfirmed PAC means: no PAC solid line, a "Waiting for you to confirm the PAC" cell, and the other two columns still shown.
4. Two members who share a last name (Reed and Hickenlooper's joint committee, or any pair) are told apart by ids only; a name-matched recipient is never a solid line.
5. A saved board replays with zero fetches and zero model calls, and fits `MAX_SHARE_BYTES` (1 MB).
6. A question naming an unknown committee or company gets a plain "I do not have records set up for that" answer, never a guess.
7. A shared joint committee's money (ONE TEAM SENATE MAJORITY) is shown once, labelled shared, and never attributed to one member.

---

### Task 1: Data-layer close-out and PAC identity

**Files:**
- Modify: `lib/sources/fec.ts` (`MEMBER_DESIGNATIONS`), `lib/money/committee-money.ts`, `docs/decisions/053-committee-money-sources.md`
- Create: `lib/money/companies.ts`, `docs/decisions/055-fec-authorized-committees.md`
- Test: `tests/unit/money/companies.test.ts`, extend `tests/unit/money/*`
- Report: `.superpowers/sdd/2026-12-14-phase-1-demo-slice/task-board-1-report.md`

**Interfaces:**
- Produces: `export type ConfirmedCompany = Company & { slug: string; label: string; confirmedPac?: { committeeId: string; name: string; connectedOrganization: string | null; checkedOn: string } }`; `export const CONFIRMED_COMPANIES: readonly ConfirmedCompany[]` (Anthropic first); `export function companyBySlug(slug: string): ConfirmedCompany | null`.

- [ ] **Step 1: Read-only live check (one call each, no keys printed):** FEC `committee/C00946111/` and the committees FEC marks "A" for the 24 members (McCormick C00800623 is one). Record in the report what each A committee is (name, designation, treasurer-free facts only) and whether it is the member's own.
- [ ] **Step 2: Failing test** that a member's A-designated committee that FEC files under the member's candidate id is included in the employee and PAC reads and one that is not the member's own is not. Decide the rule from Step 1's evidence; state it in decision 055.
- [ ] **Step 3: Implement** the rule in `MEMBER_DESIGNATIONS` and wherever `getCandidateCommittees` filters; then `companies.ts` with Anthropic's `clientName`, `clientNames` ("Anthropic", "Anthropic, PBC"), `employerSpellings` ("ANTHROPIC", "ANTHROPIC PBC", "ANTHROPIC, PBC") and the PAC id only if Step 1 shows FEC's own record names Anthropic as connected organization; otherwise leave `confirmedPac` unset and report.
- [ ] **Step 4:** Update decision 053 (PAC read from the PAC's Schedule B; joint-committee channel; first-named-quarter rule) and re-run the live check once (budget 60 FEC, 120 lda.gov). In the report, say for Cramer, Banks, Warnock and Britt whether including A committees or a missed joint committee explains the gap against the thread's numbers; do not force agreement.
- [ ] **Step 5:** `npx tsc --noEmit`, lint, unit suite, `check-no-keys`; commit.

### Task 2: A check and a filing address for FEC records

**Files:**
- Modify: `lib/map/check-link.ts` (`fits`, `checkLink`), `lib/map/record-url.ts` (`recordUrl`), `lib/map/schema.ts` only if `recordRef` needs the `fec:` form documented
- Create: `docs/decisions/056-fec-record-checks.md`
- Test: `tests/unit/map/check-link-fec.test.ts`, `tests/unit/map/record-url.test.ts`

**Interfaces:**
- Consumes: `FecDisbursement`, `FecReceipt` (`lib/sources/fec.ts`), `Legislator.fec` (`lib/sources/legislators.ts`), `getCandidateCommittees`.
- Produces: `checkLink` accepts relationship `donated_to` for a `fec:<sub_id>` record and returns `solid` only when: the record is a Schedule B row filed by the PAC, its `recipient_committee_id` belongs (by FEC candidate id, through `getCandidateCommittees`) to the member's roster FEC id, and its amount and date are present; otherwise `dropped` with a reason. `recordUrl("fec:<sub_id>")` returns the row's own filing-image address when the stored record carries one, else null.

- [ ] **Step 1: Failing tests** (real recorded fixtures from the data layer's fixture folder): a Schedule B row to a member's own committee is `solid`; to another member's committee is `dropped`; to a committee with no candidate id is `dropped`; a Schedule A employee-gift ref is `dropped` (never a line); `recordUrl` for a row with `pdf_url` returns it and for one without returns null.
- [ ] **Step 2: Implement** the FEC branch beside the lda.gov one without loosening the lda.gov rules (existing tests stay green; unknown sources still fail closed).
- [ ] **Step 3:** Decision 056 (what a solid FEC line means, why the member end is reached by ids, what stays dashed). Suite, commit.

### Task 3: A committee box backed by the roster

**Files:**
- Modify: `lib/map/backing.ts`, `docs/decisions/049-a-box-needs-a-record-behind-it.md` (add a dated "Amended by 057" line only)
- Create: `docs/decisions/057-committee-boxes-backed-by-the-roster.md`
- Test: extend `tests/unit/map/backing.test.ts`

**Interfaces:** Consumes `committeeName(code)` and `committeeMembers(code)` from `lib/member/roster.ts`. Produces: a `committee:<thomas code>` box is kept only when `committeeName(code)` is non-null and takes that name, never the model's; any other `committee:` id is dropped as before.

- [ ] **Step 1: Failing tests:** `committee:SSBK` kept and renamed to the roster's name; `committee:XXXX` dropped; a model-supplied label ignored.
- [ ] **Step 2: Implement; Step 3:** decision 057, suite, commit.

### Task 4: The company's PAC as a near match a person confirms

**Files:**
- Create: `lib/money/pac-evidence.ts`, `docs/decisions/058-pac-near-match-evidence.md`
- Modify: `lib/leads/near-match.ts` only if the PAC kind needs a new `kind` value
- Test: `tests/unit/money/pac-evidence.test.ts`

**Interfaces:** Consumes `getCommittee(id)` (`lib/sources/fec.ts`), `resolveNearMatch(db, input)`. Produces `export async function pacEvidence(company: ConfirmedCompany, deps?): Promise<PacEvidence>` with `export type PacEvidence = { committee: { id: string; name: string; connectedOrganization: string | null }; listedOnCompanyLd203: { filingUuid: string; url: string }[]; grade: "two_sources" | "one_source" | "name_only" }`. No grade ever makes a solid company-to-PAC line (decision 016).

- [ ] **Step 1: Failing tests:** FEC connected organization equals the company's name family plus one LD-203 listing = `two_sources`; only the FEC field = `one_source`; neither = `name_only`; a source that could not be read is reported as unread, never as a missing match.
- [ ] **Step 2: Implement** reading the company's own LD-203 `pacs` list through the existing lda.gov reader (no new auth). **Step 3:** decision 058 states exactly what each grade shows beside the yes and no buttons. Suite, commit.

### Task 5: Board props and the pure builder

**Files:**
- Create: `lib/openui/committee-board-schema.ts`, `lib/money/board.ts`
- Test: `tests/unit/money/board.test.ts`

**Interfaces:**
- Consumes: `CommitteeMoney`, `MemberMoney` (`lib/money/committee-money.ts`), `PacEvidence`, `ConfirmedCompany`.
- Produces: `export const committeeBoardProps` (zod; every row carries `bioguideId`, `name`, `party`, `state`, three channel cells and source refs) and `export function committeeBoard(input: { money: CommitteeMoney; company: ConfirmedCompany; pac: { evidence: PacEvidence; confirmed: boolean | null }; plain: boolean }): CommitteeBoardProps`. A cell is `{ kind: "figure", amountUsd, rowCount, sourceRef } | { kind: "none" } | { kind: "could_not_check", reason } | { kind: "waiting_for_confirmation" }`. The props have no field that adds channels.

- [ ] **Step 1: Failing tests** for each Review Focus item 1, 2, 3, 7 on real fixture data: a `could_not_check` member never produces `none`; the serialized props contain none of the banned phrases; unconfirmed PAC gives `waiting_for_confirmation` in every PAC cell; the shared joint committee appears once in `shared`, not in any member row.
- [ ] **Step 2: Implement** the builder as small pure functions (each under 50 lines): rows, joint block, details block (`employersAsFiled`, `nearClients`, `near`, `unlinked`, `unreadLobbyists`, `receivedSideTotal`, `gifts that matched no member`), footer text with the roster date. Plain-words variant for `plain: true`.
- [ ] **Step 3:** suite, commit.

### Task 6: The CommitteeBoard component

**Files:**
- Create: `components/evidence/CommitteeBoard.tsx`
- Modify: `lib/openui/library.tsx` and `lib/openui/definitions.ts` (register, server-only like `BillTimeline`), `lib/ask/leads.ts` (`SERVER_ONLY`), `lib/panel/statements.ts` (a `committeeBoardStatement` like `billCardStatement`), `docs/COMPONENTS.md` (one row)
- Test: `tests/unit/evidence/CommitteeBoard.test.tsx`, a Playwright check in `e2e/`

**Interfaces:** Consumes `CommitteeBoardProps`. Produces `CommitteeBoard` drawn by the same `Renderer`; a model-written `CommitteeBoard` is dropped.

- [ ] **Step 1: Read all ten mockups**; failing render tests: a real `table` with `th scope`, one row per seat, a sort button per column that changes order without changing figures, every figure a `SourceChip`/link, the three "never added" and roster-date lines present, a `details` block for "how this was counted", no `div` click handlers, keyboard-only reachable.
- [ ] **Step 2: Implement** in the design tokens. **Step 3:** screenshot at 1440 wide and at phone width into the report and look at them (state what you saw). Suite, commit.

### Task 7: The server-drawn map

**Files:**
- Create: `lib/money/map.ts`
- Test: `tests/unit/money/map.test.ts`

**Interfaces:** Produces `export function committeeMapLines(input: { money: CommitteeMoney; company: ConfirmedCompany; pac: { evidence: PacEvidence; confirmed: boolean | null } }): readonly string[]` returning OpenUI Lang `MapNode` and `MapLink` lines in the form `recordsMap` returns (read `lib/ask/run.ts` and `lib/map/check-stream.ts` first), passing through the same check (Tasks 2 and 3). Boxes: company, PAC only when confirmed, committee, and each member with at least one employee-gift or PAC row; links: PAC to member only, one per pair, `recordRef` `fec:<sub_id>` of the first row with the rest opened from the link's list.

- [ ] **Step 1: Failing tests:** unconfirmed PAC draws no PAC box and no line; a member with only lobbyist rows is not drawn; a `could_not_check` member is not drawn; no link has a name-matched end; line count equals the number of distinct PAC and member pairs. **Step 2: Implement; Step 3:** suite, commit.

### Task 8: The request path, with no model call

**Files:**
- Create: `lib/ask/committee-scope.ts`, `lib/ask/committee-board-run.ts`
- Modify: `lib/ask/body.ts` (`TYPED_NODE_ID` adds `committee` and `member`), `lib/ask/run.ts` (route a committee scope to the new runner), `lib/workspace/use-investigation.ts` and `components/workspace/Workspace.tsx` (committee box opens the board panel with no model call; member box opens the existing member panel), `lib/share/replay.ts`
- Test: `tests/unit/ask/committee-scope.test.ts`, `tests/unit/ask/committee-board-run.test.ts`, `tests/unit/workspace/committee-tap.test.tsx`

**Interfaces:** `export function parseCommitteeQuestion(question: string): { committeeCode: string; companySlug: string } | null` (committee by its roster name or "Senate Banking", company by `companyBySlug` label); the runner yields the same NDJSON events a first answer does (map statements, panel statement, done) and a `committee_confirm` near-match event the client answers with `resolveNearMatch`.

- [ ] **Step 1: Failing tests:** the Banking question parses; an unknown committee or company returns null and the run answers plainly (Review Focus 6); the run makes no model call (inject a model that throws); a saved copy replays with no fetch (Review Focus 5, measure with a throwing `fetch`); `committee:SSBK` tap opens the board with no `/api/ask` call; unconfirmed PAC resumes after the tap.
- [ ] **Step 2: Implement; Step 3:** suite, `tsc`, e2e for the tap path (`E2E_PORT=3231`), commit.

### Task 9: Cache, limits and the dev table

**Files:**
- Create: `lib/db/schema` addition and migration `0014_committee_board_cache.sql`, `lib/money/cache.ts`, `docs/decisions/059-live-board-limits.md`
- Modify: `lib/ask/guest-limits` (find the daily reply counter) and `lib/ask/committee-board-run.ts`
- Test: `tests/unit/money/cache.test.ts`, `tests/unit/ask/board-limits.test.ts`

**Interfaces:** `getCachedBoard(db, key: { committeeCode: string; companySlug: string; day: string }): Promise<CommitteeMoney | null>` and `putCachedBoard(...)`; a live board counts as one guest reply and an app-wide hourly cap (number chosen in decision 059, default 10 an hour) beyond which the saved board is shown with a one-line reason.

- [ ] **Step 1: Failing tests** (cache hit makes zero source calls; the 11th live board in an hour is refused with the saved board; a cached day is not served the next day). **Step 2:** generate the migration with drizzle and apply to the **dev** branch only; say so in the report. **Step 3:** decision 059, suite, commit.

### Task 10: The saved example

**Files:** Modify `lib/examples.ts`; Create `tests/unit/examples/committee-board.test.ts`; Report with the share id.

- [ ] **Step 1:** On the dev database and a local build (`EVE_NEXT_PRODUCTION_PORT=4291`), run the Banking question live (FEC and lda.gov reads only), tap yes on the PAC, use the Share button, and add `{ question, shareId }` to `lib/examples.ts` as the third example.
- [ ] **Step 2: Failing test** that opening the share replays with a throwing `fetch` and a throwing model, fits `MAX_SHARE_BYTES`, and contains none of the banned phrases. **Step 3:** screenshots of the home card and the saved board into the report. Production insert is NOT part of this task: report the SQL needed and wait for Tarik.

### Task 11: Any company, with a resolver

**Files:** Create `lib/money/resolver.ts`, `components/controls/EmployerPicker.tsx`; Modify `lib/ask/committee-scope.ts`; Test alongside.

**Interfaces:** `export async function findEmployerSpellings(company: string, deps?): Promise<{ spelling: string; giftCount: number }[]>` using FEC's `by_employer` aggregate only to discover spellings (every shown figure still a sum of listed rows); the picker lets the person untick spellings and re-run; client names come from the same near-match flow as the PAC.

- [ ] **Step 1: Failing tests:** "ANTHROPIC" also returns "PHILANTHROPIC FOUNDATION" style spellings listed unticked-by-default when they do not equal or family-match the company; the re-run uses exactly the ticked set. **Step 2: Implement; Step 3:** suite, e2e, commit.

### Task 12: The first-answer wait (added Dec 18 from one measured run)

**What was measured.** One live first answer on a local production build (commit 36e1a07, Neon dev, real `/api/ask`, question "Who started lobbying on the NO FAKES bills this year?", machine load about 7), by `.superpowers/sdd/2026-12-18-committee-board/timed-run.mjs`: question to settled 69.0 s; response headers 2.1 s; the lobbying search 1.8 to 27.3 s (25.5 s, "237 read; lda.gov was busy, the rest not read"); the model's second step started at 27.3 s, its first statement at 41.8 s, finished 47.5 s; first box on screen 43.7 s; panel statements 44.6 to 49.2 s; `ranked` at 49.3 s; `done` at 68.8 s, so the panel text was on screen about 19.5 s before the stream said done and the screen said "FILLING YOUR PANEL". Gateway cost $0.309 (the key's total delta; anything else on the key in that minute is in it). Earlier recordings read 14 to 27 s; this is one run and one time of day, so treat each stage as a finding to confirm, not an average. A working view already exists (Task 29: `lib/ask/activity.ts`, the "WORKING ON IT" step list with timers); it shows stage names and elapsed seconds, no count of forms and no reason for a wait until the step has finished.

**Files:** Modify `lib/ask/run.ts` (and whatever holds `done`: the finally block's `meter.settle`, `persistMap`, `recordHunts`, `tally.card.finish()`), `lib/ask/activity.ts`, `lib/stream/events.ts` (reuse `source_wait`, today the panel's), `components/workspace/` (working view and the busy label); Create `docs/decisions/NNN-first-answer-wait.md`; Tests alongside, plus a rerun of `timed-run.mjs`.

**Interfaces:** Consumes the existing `activity` events (`atMs`, `step`, `state`, `count`) and `source_wait`; produces no new model call and no new data. Any new wording says records and dates only; a partial lda.gov read keeps saying "could not check the rest", never "no records found" (rules 4 and 5).

- [ ] **Step 1: Find what holds `done`.** Log, numbers only, how long `meter.settle`, `persistMap`, `recordHunts` and `tally.card.finish()` each take, rerun the timed script, and write the finding into the report. Failing test first for the fix it points to: `done` and the panel's busy state end when the content is complete, or the busy line names what it still waits on.
- [ ] **Step 2: Show lda.gov's waits during the first answer.** `source_wait` (asked / not asked, `waitSec`) drives a line in the working view on the search step while it happens ("lda.gov asked us to wait N s"), not only the "busy" note after it. Failing test: a gated search makes the step row carry the wait while running.
- [ ] **Step 3: A count while the search runs.** The search step shows forms read so far when the tool reports them; if the tool cannot report progress, say so in the report and skip this step with the reason (no invented numbers).
- [ ] **Step 4: Decide, in a decision doc, whether the server draws the bill box and card it already knows in the first seconds** (as `by: "app"` statements the model's later statements must not redeclare). Write the options and costs; implement only the option the doc picks, Tarik can veto. Default if undecided: not drawn.
- [ ] **Step 5: Rerun `timed-run.mjs`** on a built copy (`npx eve build` then `npm run build`, `EVE_NEXT_PRODUCTION_PORT=4291`, `E2E_PORT=3231`; wait for load under 8; about $0.30 to $0.50), put before/after stage times and the screenshots (t02, t10, t20, t45, final) into the report and say what a visitor sees at each. Suite, commit.
