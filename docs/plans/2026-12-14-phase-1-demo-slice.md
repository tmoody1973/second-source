# Phase 1: Demo Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The one-minute demo path runs end to end on real records. A reporter types one sentence about AI-bill lobbying, a checked map grows from it, firm, bill and lead screens open on tap, a lead is dropped by a check and another holds, a near-match name stays unmerged, the call sheet links every row to its filing, and switching to Broadcast re-composes the side panel.

**Architecture:** A Next.js 16 app hosts the workspace and mounts the eve agent through `withEve`. The browser calls only two app routes (decision 017): `/api/ask` proxies the eve agent for first answers and side panels, and `/api/tap` asks the AI Gateway directly for a tap's map branch (decision 015). Both routes cut the reply into complete OpenUI Lang statements, check each `MapLink` against the record it names, and stream the checked statements to the browser as events. The browser merges them into one map program (decision 001) and renders the map and the panel with two OpenUI `Renderer`s that share one component library. Records come from typed source clients, are cached in Neon, and feed six TypeScript ports of the Latent Trace lobbying hunts that raise leads with kill checks (decisions 002, 009).

**Tech Stack:** Next.js 16.5 with React 19, TypeScript (strict), Tailwind 4.3 with shadcn/ui, `@openuidev/react-lang` and `@openuidev/lang-core` 1.3.0, eve 1.11.0, Vercel AI Gateway, `@xyflow/react` 13.1 with `@dagrejs/dagre`, Drizzle ORM 0.45 with `@neondatabase/serverless` 1.2 (PGlite in tests), zod 4, Vitest 5.1, Playwright 1.66.

**Spec:** `docs/superpowers/specs/2026-12-14-second-source-design.md`, with `docs/PRD.md` (R1 to R21 and "Data rules from Phase 0"), `docs/COMPONENTS.md`, `docs/design/DESIGN.md`, the mockups in `docs/design/mockups/`, `docs/SCENARIO-RESULTS.md`, and decisions 001 to 017 in `docs/decisions/`. Executors read the spec, the PRD and the decisions named in their task.

## Before Task 1: what Tarik provides

Nothing below starts until these are answered. The plan does not invent values for them.

1. **A Neon database.** `DATABASE_URL` is empty in `.env.local`. Either Tarik pastes a connection string for a development branch, or he says yes to Claude creating a project named `second-source` through the Neon connector, with branches `dev` and `test`.
2. **The key rename.** `.env.local` holds the Autofix key as `OPENUI_CLOUD_API_KEY`; the code and `@openuidev/server` read `THESYS_API_KEY`. Claude renames the line in `.env.local` only with Tarik's go-ahead.
3. **The daily caps (decisions 007 and 010).** Proposed from Phase 0's measured costs (Sonnet first answer $0.050, Gemini tap or panel $0.008): a guest gets 30 model replies a day, a signed-in person 150, and all guests together stop at $25 a day. Tarik confirms or changes the three numbers.
4. **Fixture size.** The parity tests need the answer key's input tables and the raw filings in git, gzipped: about 7.5 MB. Tarik says yes, or picks keeping them out of git (then the parity tests run only on his Mac, not in CI).

Clerk keys are not needed in Phase 1. Guests use the app without signing in (decision 010); sign-in arrives with saved investigations in Phase 6.

## Global Constraints

Every task's requirements include this section.

**Product rules (CLAUDE.md, verbatim in meaning, enforced in code where a task names it)**
- A solid line is one filed record. Every solid link on the map opens the exact filing behind it. Anything inferred is dashed until its checks pass.
- Web results never become solid lines. (No web results exist in Phase 1; Exa arrives in Phase 4.)
- Names never merge on a name match alone. Two records become one entity only on a shared identifier. Otherwise show a near match and let the person decide.
- Records and dates only. Screens never state or imply motive, intent or wrongdoing. Say "lobbied on", never "lobbied for" or "against", unless the filing says so.
- No result is a result. When a source returns nothing, say "no records found" and draw nothing.
- Every lead opens with what could rule it out. A lead ends as "holds" or "dropped", and a dropped lead stays visible as dropped.
- No invented data in the app. Acme AI, Sen. Example and other mockup names never appear in app code, prompts or seeded data. Tests use real recorded records.

**Data rules from Phase 0 (PRD, approved December 14, 2026)**
1. "Could not check" is its own state, with the source's name and a retry; never shown as "no records found".
2. Counts come after cleaning: de-duplicate by `filing_uuid`; amendments replace the reports they amend before any count, ranking or screen.
3. Bills match by number and Congress: a filing links to a bill only if its text names that bill's own number, in a filing year inside that Congress. A title alone never draws a link.
4. Amounts say what they are: "whole filing, all issues", and income (outside firm) or expenses (in-house). Subcontracts ("on behalf of", "OBO") stay out of totals (decision 012).
5. Both sides of a donation are shown, each labelled by who filed it.
6. A member with no FEC candidate ID shows "appointed; no campaign records", never $0.
7. Company-to-PAC joins are near matches until a person confirms; the card shows the filings behind the suggestion (decisions 011, 016).
8. FEC data for the demo is fetched ahead and cached; FEC queries run by two-year period, at most 10 committee IDs per call.
9. Repairs carry no records: the Autofix call sends the question only (8,000-character limit before the generation), and a repaired reply goes through the same record check.
10. The streaming map expects forward references: the map keeps its old version until each new node and link line is complete.

**Models (decision 014)**
- First answers: `anthropic/claude-sonnet-5.5`. Taps and tap panels: `google/gemini-3.8-flash`. Every request sets `reasoning_effort: "low"`.
- At most 12 new nodes in a first answer; at most 6 new nodes in a tap (decision 015). The app enforces both caps, not only the prompt.

**Sources (verified in Phase 0)**
- lda.gov: base `https://lda.gov/api/v1/`, header `Authorization: Token <LDA_API_KEY>`, pages of 25, 120 requests a minute with a key. Use only the filters HANDOFF.md lists as verified; unknown filters silently return everything. Quote phrases (unquoted words are ORed).
- OpenFEC: at most 10 committee IDs per call, query by two-year period, expect 422, 429 and 504.
- Senate votes from senate.gov XML, joined on LIS member ID through congress-legislators (decision 005).
- Never print, log or commit a key value. Redact `api_key=` in every logged URL. Keys load only from `.env.local` in the main checkout (`/Users/tarikmoody/Projects/second-source/.env.local`), symlinked into the worktree (Task 1), never copied.

**Design (DESIGN.md and mockups)**
- Tokens: ground `#0E0E0B`, panel `#171712`, bone `#E9E6DC`, mute `#A9A69A`, rule `#4A483F`, dim `#6E6C62`, coral `#F0705A`; dark text on coral and bone `#171712`.
- Fonts: Archivo Black (uppercase headings), Space Grotesk 400/500/600 (body), Space Mono (labels, numbers, source IDs).
- Square corners, 2px bone borders on containers, nodes and buttons, 1px `rule` inside tables, no shadows, gradients or blur.
- Workspace: 64px top bar, map two-thirds, side panel one-third (480px at 1440 wide), 24px panel padding, 16px between blocks, actions pinned to the panel bottom.
- Body text 13 to 15px in the panel, never below 12px. Touch targets at least 44px. Text contrast 4.5:1 or better.
- Real `button`, `a`, `input`, `select`, `label` elements; no click handlers on plain `div`s. Every map link has a text equivalent. The whole map is usable from the keyboard.
- The two mockup slips are fixed in the built screens: a source chip always links to its own source (mockup 01's FEC-0003 points to lda.gov), and `PersonSwitch` lists five people including Broadcast.

**Licence and credit**
- Every file ported from the Latent Trace toolkit starts with the Apache-2.0 notice, the upstream path and commit `622899bf3c22ae4e3961e939b617001694156d44`, and the line "Changed: ported from Python to TypeScript by Second Source." The repository gets a `NOTICE` file and README credit. The Latent Trace mark (logo) is never used.

**Engineering**
- TypeScript strict; no `any` in exported signatures. Immutable updates. Files under 400 lines.
- Test first for every task (superpowers:test-driven-development). Tests run offline against recorded fixtures; the only live calls are the fixture-recording scripts and Task 20's measured run.
- Look up current docs with Context7 before writing code against a library API not yet used in the session, at the version pinned in `package.json`, and say in the commit body which library ID was checked.
- Small commits; message format `<type>: <description>`, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Before every commit, scan staged files for key values with `scripts/check-no-keys.mjs` (Task 1).

## Review Focus

The five inputs or conditions most likely to bite a person using this slice that no task's main tests cover. Each has its test in the task that owns the code.

1. **A question with no records behind it** (for example "who lobbied on S. 99999"): the panel says "no records found", names the source searched, and the map draws no node for the missing bill. Test in Task 17.
2. **A name that matches several records** (Fivetran appears under client IDs 70608, 73516 and 76086): the app shows `EntityPicker` and never draws one node for all three. Test in Task 14.
3. **A guest hits the daily cap or the overall ceiling mid-tap:** the tap stops with the plain message, the map keeps every line already checked, and no half-written line appears. Test in Task 16.
4. **Two taps in quick succession** (the second before the first branch finishes): both branches merge, no node appears twice, and the panel shows the node tapped last. Test in Task 19.
5. **An appointed member with no FEC candidate ID** (Sen. Darline Graham, bioguide G000608, LIS S441): the member screen says "appointed; no campaign records", never $0. Test in Task 13.

---

## File structure

```
NOTICE                         Apache-2.0 notice for ported toolkit code
.github/workflows/ci.yml       typecheck, lint, unit tests, build on every PR and push to main
next.config.ts                 withEve(nextConfig)
proxy.ts                       Next 16 request proxy: refuses outside calls to /eve/*
drizzle.config.ts, drizzle/    schema migrations
agent/                         eve agent: agent.ts, instructions.md, hooks/, tools/
app/
  layout.tsx, globals.css      fonts and design tokens
  page.tsx                     the workspace
  api/ask/route.ts             first answers and panels, via eve, with the record check
  api/tap/route.ts             a tap's map branch, via the AI Gateway, with the record check
  api/tools/[name]/route.ts    OpenUI Query()/Mutation() reads and writes
lib/
  domain.ts                    shared types: node ids, kinds, tiers, relationships, record refs
  db/schema.ts, db/client.ts   Drizzle tables and the connection
  sources/                     result.ts, http.ts, lda.ts, fec.ts, congress.ts, senate.ts, legislators.ts
  records/cache.ts             read-through cache over source_records
  hunts/                       parse.ts and the six hunts, ported (Apache-2.0 headers)
  leads/                       raise.ts, store.ts
  checks/                      types.ts, verdict.ts, one file per pattern
  map/                         statements.ts, check-link.ts, check-stream.ts, merge.ts, layout.ts
  stream/events.ts             the event format routes send to the browser
  model/                       gateway.ts, autofix.ts
  limits/                      config.ts, spend.ts
  openui/                      library.ts, persons.ts, prompts.ts
components/
  map/ evidence/ testing/ controls/ outputs/ workspace/
scripts/
  check-no-keys.mjs            staged-file key scan
  fixtures/record-*.ts         one-off live recorders for test fixtures
  prefetch-demo.ts             fills the cache for the demo thread (data rule 8)
tests/
  fixtures/                    recorded real responses, gzipped where large
  unit/ (mirrors lib/)         Vitest
  e2e/                         Playwright
```

---

### Task 1: Worktree, app skeleton, design tokens, CI

**Requirements:** none directly; every later task stands on it. **Components:** none.

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `app/layout.tsx`, `app/globals.css`, `app/page.tsx` (placeholder), `components.json` (shadcn), `vitest.config.ts`, `playwright.config.ts`, `.github/workflows/ci.yml`, `NOTICE`, `scripts/check-no-keys.mjs`, `README.md` (credit section)
- Modify: `.gitignore` (add `.next/`, `node_modules/`, `.env.local` stays ignored, `playwright-report/`), `.env.example` (`OPENUI_CLOUD_API_KEY` line becomes `THESYS_API_KEY`; add `EVE_INTERNAL_TOKEN`)
- Test: `tests/unit/tokens.test.ts`, `tests/unit/check-no-keys.test.ts`

**Interfaces:**
- Produces: CSS custom properties `--ground --panel --bone --mute --rule --dim --coral --on-light` and Tailwind theme colours of the same names; font CSS variables `--font-display`, `--font-body`, `--font-mono`; `npm run typecheck | lint | test | build | e2e`.

- [ ] **Step 1: Create the worktree.** Use superpowers:using-git-worktrees to create branch `phase-1-demo-slice` in `.worktrees/phase-1`. Symlink the keys: `ln -s /Users/tarikmoody/Projects/second-source/.env.local .worktrees/phase-1/.env.local`. Run `git check-ignore .env.local` in the worktree; expected output `.env.local`.
- [ ] **Step 2: Scaffold.** `npx create-next-app@16.5.1` into the worktree root (TypeScript, App Router, ESLint, Tailwind, no `src/`), then `npx shadcn@latest init` with the New York style and CSS variables. Pin the versions listed under Tech Stack in `package.json`.
- [ ] **Step 3: Write the failing tests.**
  - `tokens.test.ts`: reads `app/globals.css` and asserts each of the seven token hex values from Global Constraints appears exactly once as a `--name: #HEX` declaration, and that no `border-radius` other than `0` is declared.
  - `check-no-keys.test.ts`: `findKeyValues(files: {path, text}[], secrets: string[])` returns `[{path, line}]` for a file containing a secret and `[]` for a clean file; it never returns the secret itself.
- [ ] **Step 4: Run** `npx vitest run tests/unit` — expected FAIL (files missing).
- [ ] **Step 5: Implement.** Tokens and fonts (`next/font/google`: Archivo Black, Space Grotesk 400/500/600, Space Mono 400/700) in `app/globals.css` and `app/layout.tsx`; Tailwind theme maps to the tokens; shadcn's radius variable set to `0`. `scripts/check-no-keys.mjs` exports `findKeyValues`, and as a CLI reads `.env.local` values in memory, scans `git diff --cached --name-only` files, prints only paths and line numbers, and exits 1 on a hit. `NOTICE` names the Latent Trace toolkit, its Apache-2.0 licence and the upstream URL `https://github.com/latentrace/toolkit`. README gets a "Credit" section (method and lobbying screens from Latent Trace, Apache-2.0 code, CC BY 4.0 docs). CI runs `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` with no secrets; tests must not need keys.
- [ ] **Step 6: Run** `npm run typecheck && npm test && npm run build` — expected PASS. Push the branch and confirm the CI run is green with `gh run list --branch phase-1-demo-slice --limit 1`.
- [ ] **Step 7: Prove CI catches a failure.** Break one assertion in `tokens.test.ts`, push, and watch it go red; revert and push; watch it go green. Note both run URLs in the task report.
- [ ] **Step 8: Commit** after `node scripts/check-no-keys.mjs` prints nothing: `chore: app skeleton, design tokens, key scan and CI`.

Hand-off line for Tarik in the task report: branch protection on `main` requiring the CI check is a manual GitHub settings step.

---

### Task 2: Database schema and shared domain types

**Requirements:** data model for R4, R11 to R14, decisions 007 and 010. **Components:** none.

**Files:**
- Create: `lib/domain.ts`, `lib/db/schema.ts`, `lib/db/client.ts`, `drizzle.config.ts`, `drizzle/0000_*.sql` (generated)
- Test: `tests/unit/db/schema.test.ts`, `tests/unit/domain.test.ts`

**Interfaces:**
- Produces, in `lib/domain.ts`:
  - `type NodeKind = 'organization' | 'member' | 'lobbyist' | 'lobbying_firm' | 'committee' | 'bill' | 'lead'`
  - `type Tier = 'ground_truth' | 'corroborated' | 'tentative' | 'lead'`
  - `type Relationship = 'donated_to' | 'hired' | 'lobbied_on' | 'holds_position' | 'held_position_at' | 'sits_on' | 'sponsored' | 'voted_on' | 'same_as'`
  - `type RecordRef = \`lda:${string}\` | \`fec:${string}\` | \`congress:${string}\` | \`senate:${string}\``
  - `type NodeId` built only by `nodeId(kind, identifier)`: `client:<lda client id>`, `registrant:<lda registrant id>`, `lobbyist:<lda lobbyist id>`, `bill:<type><number>-<congress>` (e.g. `bill:s4591-119`), `member:<bioguide>`, `fec_committee:<FEC id>`, `committee:<thomas id>`, `lead:<uuid>`. `parseNodeId(id)` returns `{ kind, identifier } | null`. A node id always carries an identifier, so two records can only share a node by sharing one (rule 3).
  - `function relationshipLabel(r: Relationship): string` — `lobbied_on` → "lobbied on", `hired` → "hired", `donated_to` → "gave", `same_as` → "confirmed same as".
- Produces, in `lib/db/schema.ts`: the PRD's 13 tables (`users`, `orgs`, `investigations`, `pins`, `watches`, `queue_items`, `nodes`, `edges`, `investigation_nodes`, `leads`, `checks`, `source_records`, `sync_runs`) with the PRD's key fields, plus one added table `spend_daily (day date, who text, cents integer, primary key (day, who))` for the caps. `investigations.owner` holds a Clerk user id or `guest:<uuid>`. `source_records` is unique on `(source, record_id)` and has `ref text unique`, `url text not null`, `payload jsonb not null`, `fetched_at timestamptz`. `checks.result` is one of `rules_it_out | does_not_rule_it_out | needs_you | could_not_check | not_run`.
- Produces, in `lib/db/client.ts`: `getDb(): Db` (Neon serverless driver from `DATABASE_URL`) and `createTestDb(): Promise<Db>` (PGlite in memory with migrations applied).

- [ ] **Step 1: Write the failing tests.**
  - `domain.test.ts`: `parseNodeId(nodeId('bill', 's4591-119'))` deep-equals `{kind:'bill', identifier:'s4591-119'}`; `parseNodeId('CHAMBER OF COMMERCE')` is `null`; `relationshipLabel('lobbied_on')` is `"lobbied on"`; no `Relationship` label contains "for" or "against".
  - `schema.test.ts` (PGlite): inserting two `source_records` rows with the same `(source, record_id)` throws; a `checks` row with result `maybe` is rejected by a check constraint; `spend_daily` upsert adds cents for the same `(day, who)`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/db tests/unit/domain.test.ts` — expected FAIL.
- [ ] **Step 3: Implement** the types, schema and both clients. Look up Drizzle's PGlite driver and Neon serverless driver in Context7 at the pinned versions first. Generate the migration with `npx drizzle-kit generate`.
- [ ] **Step 4: Run** the tests — expected PASS. Then apply the migration to the Neon `dev` branch: `npx drizzle-kit migrate` (reads `DATABASE_URL` through the symlinked `.env.local`); expected "migrations applied". This write goes to Tarik's database: run it only after the "Before Task 1" answer.
- [ ] **Step 5: Commit** `feat: database schema and shared domain types`.

---

### Task 3: Source result type and the lda.gov client

**Requirements:** R4, R11; data rules 1, 2, 3, 4. **Components:** none.

**Files:**
- Create: `lib/sources/result.ts`, `lib/sources/http.ts`, `lib/sources/lda.ts`, `scripts/fixtures/record-lda.ts`
- Create fixtures: `tests/fixtures/lda/radius-400599826.json` (copy of `/Users/tarikmoody/Projects/second-source/scripts/phase0/out/pub-b11-registrant-400599826.json`), `tests/fixtures/lda/filings/<uuid>.json` for `5892e365-0bf8-43f8-ab50-e215ddbdadc7`, `9c77e617-034a-4699-9be7-ad87582b6061`, `00378105-c9a7-4056-9518-092b71a301a1`, `3754d07c-7ecc-4531-85c0-e4c3de7642a6` (extracted from `scripts/phase0/out/ai-filings-2026-ordered.json` in the main checkout), and `tests/fixtures/lda/page-with-repeats.json` (one recorded search page in which a filing appears once per matching activity)
- Test: `tests/unit/sources/lda.test.ts`, `tests/unit/sources/http.test.ts`

**Interfaces:**
- Produces, in `lib/sources/result.ts`:
  ```ts
  type SourceName = 'lda' | 'fec' | 'congress' | 'senate' | 'legislators'
  type SourceResult<T> =
    | { status: 'ok'; rows: readonly T[]; fetchedAt: string }
    | { status: 'none'; fetchedAt: string }
    | { status: 'could_not_check'; source: SourceName; reason: 'rate_limited' | 'timeout' | 'server_error' | 'bad_request'; httpStatus?: number; retryAfterSec?: number }
  ```
- Produces, in `lib/sources/http.ts`: `getJson(source: SourceName, url: URL, init: RequestInit, opts?: { timeoutMs?: number; fetchImpl?: typeof fetch }): Promise<SourceResult<unknown>>` with a per-source token bucket (lda 120/min, fec 1000/hour), one retry on 429 honouring `Retry-After`, and `redactUrl(url): string` replacing any `api_key=` value with `api_key=REDACTED`.
- Produces, in `lib/sources/lda.ts`:
  - `type LdaFilingQuery` whose keys are only `client_name | registrant_name | lobbyist_name | filing_year | filing_period | filing_type | client_state | lobbyist_covered_position | filing_specific_lobbying_issues | client_id | registrant_id | ordering`. Anything else is a type error.
  - `searchFilings(q: LdaFilingQuery, opts?: { maxPages?: number }): Promise<SourceResult<LdaFiling>>` — pages through results 25 at a time, de-duplicates by `filing_uuid`, then applies `applyAmendments`.
  - `getFiling(uuid: string): Promise<SourceResult<LdaFiling>>`
  - `applyAmendments(filings: readonly LdaFiling[]): readonly LdaFiling[]` — an amendment (filing type ending in `A`, e.g. `1A`) replaces the original with the same registrant id, client id, filing year and filing period; the latest `dt_posted` wins; the replaced filing's uuid is kept on the survivor as `amends: string[]`.
  - `billMatches(filing: LdaFiling, bill: { congress: number; type: 's' | 'hr' | 'sjres' | 'hjres'; number: number }): boolean` — true only when the activity text names that bill's own number in any spelling (`S. 4591`, `S.4591`, `S 4591`) and the filing year is inside that Congress (119th: 2025 or 2026).
  - `amountOf(filing): { usd: number | null; kind: 'income' | 'expenses'; label: 'whole filing, all issues' }`

- [ ] **Step 1: Write the failing tests.**
  - `searchFilings` over `page-with-repeats.json` (fake fetch) returns each `filing_uuid` once.
  - `applyAmendments` over the Radius fixture keeps `0cbc32ed-55c5-4b5f-bede-4eeecc5de51f` (type `1A`, income 30000) in place of `cf029e6d-05a0-4451-9efa-8444890a9ec0` (type `Q1`, income 110000), with `amends` containing `cf029e6d-…`; the registration `f8e84a8c-…` (type `RA`) is untouched.
  - `billMatches`: Spotify `9c77e617-…` matches S. 1367 (119th); RIAA `00378105-…` matches S. 1367; Verizon `5892e365-…` matches H.R. 2794 and does **not** match S. 1367; the Chamber `3754d07c-…` matches both S. 1367 and H.R. 2794; any of them with `congress: 118` is false.
  - `amountOf` on the Chamber filing returns `{usd: 16480000, kind: 'expenses', label: 'whole filing, all issues'}`.
  - `http.test.ts`: a fake 429 then 200 returns `ok`; two 429s return `could_not_check` with `reason: 'rate_limited'` and the source name; a 504 returns `could_not_check` / `server_error`; a 200 with an empty `results` array returns `none`; an abort after `timeoutMs` returns `timeout`; `redactUrl('https://api.open.fec.gov/v1/x?api_key=abc&q=1')` contains `api_key=REDACTED` and not `abc`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/sources` — expected FAIL.
- [ ] **Step 3: Implement** the three files. `record-lda.ts` takes uuids and a query on the command line, calls lda.gov with the key, and writes fixtures with any key value stripped; run it once for `page-with-repeats.json` with `node --env-file=.env.local --experimental-strip-types scripts/fixtures/record-lda.ts`.
- [ ] **Step 4: Run** the tests — expected PASS.
- [ ] **Step 5: Commit** `feat: lda.gov client with de-duplication, amendments and bill matching`.

---

### Task 4: OpenFEC, Congress.gov, senate.gov and congress-legislators clients

**Requirements:** R4, R7 (member and bill screens), R14; data rules 1, 5, 6, 8. **Components:** none.

**Files:**
- Create: `lib/sources/fec.ts`, `lib/sources/congress.ts`, `lib/sources/senate.ts`, `lib/sources/legislators.ts`, `scripts/fixtures/record-fec.ts`, `scripts/fixtures/record-congress.ts`
- Create fixtures: `tests/fixtures/senate/vote_119_2_00306.xml` (from `scripts/phase0/out/rep-sj-vote_119_2_00306.xml`), `tests/fixtures/legislators/legislators-current.json.gz` (from `scripts/phase0/out/rep-legislators-current.json`), `tests/fixtures/fec/committee-C00521328.json` and `committee-C00228296.json` (recorded), `tests/fixtures/fec/schedule-a-sample.json` (one recorded page of receipts for a committee on the demo map), `tests/fixtures/congress/s4591-119.json`, `s1367-119.json`, `hr2794-119.json`, `hr8915-119.json` (recorded, with actions and cosponsors)
- Test: `tests/unit/sources/fec.test.ts`, `congress.test.ts`, `senate.test.ts`, `legislators.test.ts`

**Interfaces:**
- Consumes: `getJson`, `SourceResult` (Task 3).
- Produces:
  - `fec.getCommittee(id: string): Promise<SourceResult<FecCommittee>>` with `affiliated_committee_name`, `organization_type`, `designation`, `lobbyist_registrant_pac`.
  - `fec.getReceipts(q: { committeeIds: readonly string[]; twoYearPeriod: number; minAmount?: number }): Promise<SourceResult<FecReceipt>>` — throws a `RangeError` before any request when given more than 10 committee ids; every row carries `filedBy: 'committee' | 'campaign'` (data rule 5) and its own `pdf_url`.
  - `congress.getBill(b: { congress: number; type: string; number: number }): Promise<SourceResult<CongressBill>>` with sponsor, cosponsors, committees, actions, latest action.
  - `senate.getVote(congress: number, session: number, vote: number): Promise<SourceResult<SenateVote>>` with each member's `lisId` and position.
  - `legislators.load(): Promise<Legislators>`; `legislators.byLis(lisId): Legislator | null`; `legislators.byBioguide(id): Legislator | null`; `Legislator` has `bioguide`, `lis?`, `fec: readonly string[]`, name, party, state, chamber, `appointed: boolean`, office phone.
  - `memberMoneyStatus(l: Legislator): 'has_campaign_records' | 'appointed_no_campaign_records'` — the second when `fec` is empty.

- [ ] **Step 1: Write the failing tests.**
  - `senate.test.ts` + `legislators.test.ts`: every one of the 100 members in `vote_119_2_00306.xml` resolves through `byLis` to exactly one bioguide id.
  - `legislators.test.ts`: `byBioguide('G000608')` has `lis: 'S441'`, state SC, `fec` empty; `memberMoneyStatus` of it is `appointed_no_campaign_records`.
  - `fec.test.ts`: `getReceipts` with 11 ids throws `RangeError` and makes no fetch; `getCommittee('C00521328')` returns affiliated name `TNC (US) HOLDINGS, INC.` and `lobbyist_registrant_pac` true; `getCommittee('C00228296')` returns affiliated name `NONE`; a 422 from the fake fetch returns `could_not_check` with `source: 'fec'` (never `none`).
  - `congress.test.ts`: `getBill(s4591-119)` latest action includes the June 24, 2026 Judiciary report; sponsor and committees are present; a 404 returns `none`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/sources` — expected FAIL for the new files.
- [ ] **Step 3: Implement.** Record the FEC and Congress fixtures once with the recorder scripts (keys from `.env.local`, stripped from output). Look up the Congress.gov v3 bill, actions and cosponsors endpoints before writing; the PRD's endpoint names were from memory.
- [ ] **Step 4: Run** the tests — expected PASS.
- [ ] **Step 5: Commit** `feat: OpenFEC, Congress.gov, Senate vote and legislator clients`.

---

### Task 5: Record cache and the demo prefetch

**Requirements:** R4; data rule 8. **Components:** none.

**Files:**
- Create: `lib/records/cache.ts`, `scripts/prefetch-demo.ts`
- Test: `tests/unit/records/cache.test.ts`

**Interfaces:**
- Consumes: the source clients (Tasks 3, 4), `createTestDb`/`getDb` (Task 2), `RecordRef` (Task 2).
- Produces:
  - `type SourceRecord = { ref: RecordRef; source: SourceName; nativeId: string; url: string; fetchedAt: string; payload: unknown }`
  - `refFor(source, nativeId): RecordRef`
  - `putRecords(db, rows: readonly SourceRecord[]): Promise<void>` (upsert on `ref`)
  - `getRecord(db, ref: RecordRef): Promise<SourceRecord | null>`
  - `getRecords(db, refs: readonly RecordRef[]): Promise<ReadonlyMap<RecordRef, SourceRecord>>`
  - `cached<T>(db, key: { source: SourceName; query: string }, fetcher: () => Promise<SourceResult<T>>, toRecord: (row: T) => SourceRecord, maxAgeHours: number): Promise<SourceResult<T>>` — writes a `sync_runs` row on every live fetch; a `could_not_check` result is returned as is and never cached; a `none` result is cached so the same empty query does not hit the source again within `maxAgeHours`.
  - `url` always comes from the record itself (`filing_document_url` for lda, `pdf_url` for FEC, the congress.gov bill page, the senate.gov vote page); `refFor` never builds a URL.

- [ ] **Step 1: Write the failing tests** (PGlite): `cached` calls the fetcher once for two calls within `maxAgeHours`; a `could_not_check` result is not stored and the next call fetches again; `getRecords` returns only refs that exist; an lda record's `url` equals its payload's `filing_document_url`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/records` — expected FAIL.
- [ ] **Step 3: Implement** `cache.ts`. Then `prefetch-demo.ts`: for S. 4591, S. 1367, H.R. 2794 and H.R. 8915 (119th), fetch the bill records, every 2025 and 2026 lda filing whose text names one of the four numbers (quoted searches for each spelling and the short title "NO FAKES", then `billMatches`), each filing's registrant and client records, and FEC committee records plus 2025–2026 receipts for every committee the PAC research (`scripts/phase0/out/results-pac.md`) linked to a client on those filings by a filed field. Print counts per source. It writes to the database, so it runs against the `dev` branch only.
- [ ] **Step 4: Run** the tests — expected PASS. Run `node --env-file=.env.local --experimental-strip-types scripts/prefetch-demo.ts` and paste its counts into the task report.
- [ ] **Step 5: Commit** `feat: record cache and demo prefetch`.

---

### Task 6: Answer-key fixtures and the filing flattener port

**Requirements:** R11 (decision 002 parity). **Components:** none.

**Files:**
- Create: `lib/hunts/parse.ts` (port of `wt/sources/lda/lda_parse.py`), `lib/hunts/csv.ts`
- Create fixtures (gzipped, from the main checkout): `tests/fixtures/answer-key/raw-filings.json.gz` (from `scripts/phase0/out/ai-filings-2026-ordered.json`), `filings.csv.gz`, `activities.csv.gz`, `foreign_and_affiliated.csv.gz`, `convictions.csv.gz` (from `scripts/phase0/out/answer-key/filings_2026_quoted_ai/`); the hunt outputs in `scripts/phase0/out/answer-key/hunts_2026_quoted_ai/` are already tracked and are read in place.
- Test: `tests/unit/hunts/parse.test.ts`

**Interfaces:**
- Produces:
  - `flatten(filings: readonly LdaFiling[]): { filings: readonly FilingRow[]; activities: readonly ActivityRow[]; foreign: readonly ForeignRow[]; convictions: readonly ConvictionRow[] }` — row fields named exactly as the CSV headers (`filing_uuid, filing_type, … filing_document_url` for filings; read the other headers from the fixtures).
  - `readCsv(gzPath): Promise<readonly Record<string, string>[]>` and `toCsvValue(v): string` matching Python's `csv` module output for the parity comparison.

- [ ] **Step 1: Clone the toolkit fresh** into the session scratchpad: `git clone https://github.com/latentrace/toolkit <scratchpad>/toolkit && git -C <scratchpad>/toolkit checkout 622899bf3c22ae4e3961e939b617001694156d44`. Read `wt/sources/lda/lda_parse.py` (210 lines) in full.
- [ ] **Step 2: Write the failing test.** `flatten(raw filings)` produces 2,731 filing rows, 48,699 activity rows and 38 foreign or affiliated rows (the counts in the answer key's `RUN_DIGEST.md`); for every `filing_uuid`, every column of the TS filing row equals the fixture CSV row after `toCsvValue`; activity rows compare as a multiset keyed by `filing_uuid` and position.
- [ ] **Step 3: Run** `npx vitest run tests/unit/hunts/parse.test.ts` — expected FAIL.
- [ ] **Step 4: Port** `lda_parse.py` line by line into `lib/hunts/parse.ts` with the licence header from Global Constraints. Keep its function names in camelCase and its column order.
- [ ] **Step 5: Run** the test — expected PASS. If a column differs, read the Python for that column again before changing the test; the Python output is the answer.
- [ ] **Step 6: Commit** `feat: port the toolkit's filing flattener with parity test`.

---

### Task 7: Hunts port, part A: peer anomalies and one-shot whales

**Requirements:** R11. **Components:** none.

**Files:**
- Create: `lib/hunts/peer-anomalies.ts`, `lib/hunts/one-shot-whales.ts`, `lib/hunts/common.ts` (ports of `_num`, `_q`, `_url`, `_urls`, `_tokens`, `_percentile`, `_fold`)
- Test: `tests/unit/hunts/peer-anomalies.test.ts`, `tests/unit/hunts/one-shot-whales.test.ts`

**Interfaces:**
- Consumes: `readCsv`, `FilingRow` (Task 6).
- Produces: `peerAnomalies(filings, opts?)` and `oneShotWhales(filings, opts?)`, each with the same parameters and defaults as `peer_anomalies(filings, measure="income", by="registrant_name", segment="filing_type", …)` and `one_shot_whales(filings, by="client_name", measure="income", max_count=1, rarity_pct=95.0, k=50)` in `lda_hunts.py`, returning rows whose fields are the answer key's CSV headers (`filing_uuid, group_key, segment, measure, measure_value, group_n, group_median, score, ratio_to_median, direction, low_confidence, client_name, filing_year, filing_period, filing_document_url, why, query_json` for peer anomalies). Both are generic over the row type so they also run on FEC receipts (`measure: 'contribution_receipt_amount'`, `by: 'committee_id'`), as the spec's "FEC data in leads" note says.

- [ ] **Step 1: Read** `lda_hunts.py` lines 1 to 225 in the fresh clone.
- [ ] **Step 2: Write the failing tests.** On the fixture `filings.csv.gz`, `peerAnomalies` returns exactly the 25 rows of `peer_anomalies.csv` and `oneShotWhales` returns 0 rows, matching `one_shot_whales.csv`; every column equal after `toCsvValue` (floats formatted as Python does), compared in the answer key's order. The first peer row is `1bd28579-d0e7-4a9b-88ea-c6beec623d7c`, group INVARIANT LLC, ratio 0.125, direction low. A third test runs `peerAnomalies` on `tests/fixtures/fec/schedule-a-sample.json` rows with the FEC options and asserts every output row carries a `filing_uuid`-equivalent receipt id and its `pdf_url`.
- [ ] **Step 3: Run** — expected FAIL.
- [ ] **Step 4: Port** the functions with the licence header.
- [ ] **Step 5: Run** — expected PASS.
- [ ] **Step 6: Commit** `feat: port peer-anomaly and one-shot-whale hunts with parity tests`.

---

### Task 8: Hunts port, part B: boilerplate and slips

**Requirements:** R11. **Components:** none.

**Files:**
- Create: `lib/hunts/boilerplate.ts`, `lib/hunts/slips.ts`
- Test: `tests/unit/hunts/boilerplate.test.ts`, `tests/unit/hunts/slips.test.ts`

**Interfaces:**
- Produces: `boilerplate(activities, opts?)` mirroring `boilerplate(activities, min_copies=3, mill_share=0.8, filings=None)`; `slips(filings, activities, opts?)` mirroring `slips(filings, activities, min_filings=10, rare_share=0.1, length_factor=3.0, min_long_chars=300)` and its `_base_type`. Rows use the answer key's CSV headers.

- [ ] **Step 1: Read** `lda_hunts.py` lines 226 to 354.
- [ ] **Step 2: Write the failing tests.** `boilerplate` returns the 1,371 rows of `boilerplate.csv`; `slips` returns the 193 rows of `slips.csv` (177 `long_description`, 8 `rare_field:covered_positions`, 6 `rare_field:foreign_entities`, 2 `rare_field:affiliated_organizations`); all columns equal, answer-key order.
- [ ] **Step 3: Run** — expected FAIL. **Step 4: Port. Step 5: Run** — expected PASS.
- [ ] **Step 6: Commit** `feat: port boilerplate and slip hunts with parity tests`.

---

### Task 9: Hunts port, part C: revolving door and foreign principals

**Requirements:** R11. **Components:** none.

**Files:**
- Create: `lib/hunts/revolving-door.ts`, `lib/hunts/foreign-principals.ts`, `lib/hunts/index.ts`
- Test: `tests/unit/hunts/revolving-door.test.ts`, `tests/unit/hunts/foreign-principals.test.ts`, `tests/unit/hunts/run.test.ts`

**Interfaces:**
- Produces: `revolvingDoor(activities, filings?)` mirroring `revolving_door` and `_entity_match`; `foreignPrincipals(filings, foreign?)` mirroring `foreign_principals`; and in `index.ts`:
  ```ts
  type PatternId = 'peer_anomaly' | 'one_shot_whale' | 'boilerplate' | 'slip' | 'revolving_door' | 'foreign_principal'
  type HuntRow = { patternId: PatternId; filingUuid: string; row: Readonly<Record<string, string>> }
  function runHunts(tables: { filings; activities?; foreign? }, which?: readonly PatternId[]): { rows: readonly HuntRow[]; notRun: readonly PatternId[] }
  ```
  A hunt whose table is missing is listed in `notRun`, never returned as empty (the toolkit's rule).

- [ ] **Step 1: Read** `lda_hunts.py` lines 355 to 550.
- [ ] **Step 2: Write the failing tests.** `revolvingDoor` returns the 2,104 rows of `revolving_door.csv`; `foreignPrincipals` returns the 20 rows of `foreign_principals.csv`, including filing `0200656a-c22b-464c-a506-6fe1932e4dde` (client FANUC AMERICA CORPORATION, registrant DLA PIPER LLP (US), foreign entity FANUC CORPORATION, ownership 100.00, country JP); `runHunts` without `activities` lists `boilerplate`, `slip` and `revolving_door` in `notRun`.
- [ ] **Step 3: Run** — expected FAIL. **Step 4: Port. Step 5: Run** — expected PASS.
- [ ] **Step 6: Commit** `feat: port revolving-door and foreign-principal hunts with parity tests`.

---

### Task 10: Leads, kill checks and verdicts

**Requirements:** R11, R12, R13; decision 009; rule 6. **Components:** feeds `LeadCard`, `CheckSteps`, `VerdictChip`.

**Files:**
- Create: `lib/leads/raise.ts`, `lib/leads/store.ts`, `lib/checks/types.ts`, `lib/checks/verdict.ts`, `lib/checks/peer-anomaly.ts`, `one-shot-whale.ts`, `boilerplate.ts`, `slip.ts`, `revolving-door.ts`, `foreign-principal.ts`, `lib/checks/index.ts`
- Test: `tests/unit/checks/*.test.ts`, `tests/unit/leads/raise.test.ts`

**Interfaces:**
- Consumes: `HuntRow`, `PatternId` (Task 9); `SourceRecord`, `getRecords` (Task 5); the lda client (Task 3).
- Produces:
  ```ts
  type CheckState = 'not_run' | 'rules_it_out' | 'does_not_rule_it_out' | 'needs_you' | 'could_not_check'
  type CheckDef = { id: string; question: string; settledBy: 'code' | 'person'; run: (lead: Lead, ctx: CheckContext) => Promise<CheckOutcome> }
  type CheckOutcome = { state: CheckState; resultText: string; evidenceRefs: readonly RecordRef[] }
  type Lead = { id: string; patternId: PatternId; plainName: string; headline: string; subjectNodeId: NodeId; evidenceRefs: readonly RecordRef[]; status: 'open' | 'holds' | 'dropped'; droppedBy?: { checkId: string; resultText: string; evidenceRefs: readonly RecordRef[] } }
  function verdict(outcomes: ReadonlyMap<string, CheckOutcome>, defs: readonly CheckDef[]): Pick<Lead, 'status' | 'droppedBy'>
  function checksFor(p: PatternId): readonly CheckDef[]
  function raiseLeads(rows: readonly HuntRow[]): readonly Lead[]
  function runCheck(db, leadId: string, checkId: string, personAnswer?: 'rules_it_out' | 'does_not_rule_it_out'): Promise<{ outcome: CheckOutcome; lead: Lead }>
  // personAnswer is accepted only for checks settled by a person; for code checks it is rejected
  ```
  `verdict`: any `rules_it_out` → `dropped` with that check's reason; every check answered and none rules it out → `holds`; otherwise `open`. `needs_you` and `could_not_check` keep a lead open. The model never sets a verdict.

The checks, from the toolkit's kill checks (COMPONENTS.md "First six lead types") and decision 009. Questions are shown as written here.

| Pattern (plain name on screen) | Check id and question | Settled by | What code does |
|---|---|---|---|
| Spending far outside this filer's normal | `pa_ytd` "Is this a year-to-date figure set against quarterly ones?" | code | Rules it out when the amount equals the sum of the same registrant-client pair's earlier quarters this year plus a quarter's amount, within 1% |
| | `pa_amend` "Was this filing amended?" | code | Rules it out when an amendment for the same registrant, client, year and period exists, citing the amendment |
| | `pa_merge` "Did two registrants merge?" | person | Shows the registrant ids and names across the filer's filings |
| One-time top-tier client | `ow_alias` "Does the client file under another name?" | person | Lists other client ids with similar names as near matches; never merges |
| | `ow_span` "Does the engagement span a registration and a termination?" | code | Rules it out when a registration and a termination for the same registrant-client pair are on file |
| Copy-and-paste filings | `bp_form` "Is the phrase the form's own suggested wording?" | person | Shows the phrase and how many registrants use it |
| The filing that breaks the pattern | `sl_counsel` "Did the filer change counsel or software?" | person | Shows the filer's filings around the slip with their signers |
| | `sl_boiler` "Is the named office boilerplate elsewhere?" | code | Rules it out when the rare field's value appears in filings of 3 or more other registrants |
| Former official now lobbying | `rd_identity` "Is this a different person with the same name?" | code | Does not rule out when the lobbyist id matches on every filing cited; otherwise needs you |
| | `rd_window` "Did the listed post end before any cooling-off window?" | code | Rules it out when the covered-position text gives an end year at least 2 full years before the filing year; needs you when it gives none |
| | `rd_permitted` "Is the contact documented as permitted?" | person | Shows the covered-position text and the filing |
| Foreign interest behind a client | `fp_line` "Is the foreign holding below 20 percent?" | code | Rules it out when `ownership_percentage` is under 20 |
| | `fp_fara` "Is the registrant exempt from FARA because it registered under the lobbying law?" | person | Shows the registration; the text says this must be confirmed by legal research before it is stated |

- [ ] **Step 1: Write the failing tests.**
  - `verdict.test.ts`: one `rules_it_out` among `not_run` gives `dropped` with that check's id; all `does_not_rule_it_out` gives `holds`; one `needs_you` and the rest `does_not_rule_it_out` gives `open`; `could_not_check` gives `open`.
  - `peer-anomaly.test.ts`: a peer-anomaly lead on Radius filing `cf029e6d-…` gets `pa_amend` → `rules_it_out` citing `lda:0cbc32ed-55c5-4b5f-bede-4eeecc5de51f`.
  - `foreign-principal.test.ts`: the FANUC lead (`0200656a-…`, 100.00) gets `fp_line` → `does_not_rule_it_out`; `fp_fara` → `needs_you`.
  - `revolving-door.test.ts`: the Chamber Q3 filing `3754d07c-…` lobbyist JONATHAN BURKS (id 155570), covered positions ending 2015, filing year 2026: `rd_window` → `rules_it_out` with text naming both years; a lead whose covered position has no year → `needs_you`.
  - `raise.test.ts`: every `HuntRow` becomes a lead with status `open`, `evidenceRefs` including its filing, and a `headline` that contains none of the words "improper", "illegal", "corrupt", "bribe", "influence peddling", "for", "against" (a word-boundary test over the plain-name templates).
  - `store` round trip on PGlite: a dropped lead reads back as dropped with its reason (rule 6: dropped leads stay).
- [ ] **Step 2: Run** `npx vitest run tests/unit/checks tests/unit/leads` — expected FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — expected PASS.
- [ ] **Step 5: Commit** `feat: leads, kill checks and verdicts for the six lobbying patterns`.

---

### Task 11: Statement splitting, link checking and the streaming merge

**Requirements:** R2, R3, R4; decisions 001, 015, 017; data rule 10. **Components:** none directly; feeds `MapCanvas`.

**Files:**
- Create: `lib/map/statements.ts`, `lib/map/check-link.ts`, `lib/map/check-stream.ts`, `lib/map/merge.ts`, `lib/stream/events.ts`
- Create fixtures: `tests/fixtures/replies/` — copy from `/Users/tarikmoody/Projects/second-source/scripts/phase0/out/mdl-replies/` the files `anthropic_claude-sonnet-5.5_effort-low_r1_1-reporter.txt` (the first-answer fixture), `anthropic_claude-sonnet-5.5_effort-low_r1_5-no-records.txt`, `anthropic_claude-sonnet-5.5_effort-low_r1_3-deeper.txt`, `google_gemini-3.8-flash_effort-low_r1_3-deeper.txt`, and both `*_effort-low_tap-nodesOnly_r1.txt`; plus `scripts/phase0/out/mdl-results-effort-low.json` for their record cache
- Test: `tests/unit/map/*.test.ts`

**Interfaces:**
- Consumes: `parseNodeId`, `RecordRef`, `Relationship` (Task 2); `SourceName` (Task 3); `SourceRecord` (Task 5); `billMatches` (Task 3); `createParser`, `mergeStatements` from `@openuidev/lang-core`.
- Produces:
  - `lib/stream/events.ts`:
    ```ts
    type StreamEvent =
      | { type: 'statements'; target: 'map' | 'panel'; text: string }
      | { type: 'link_dropped'; from: string; to: string; recordRef: string; reason: 'record_not_on_file' | 'record_does_not_show_link' }
      | { type: 'node_capped'; nodeId: string }
      | { type: 'could_not_check'; source: SourceName; retryAfterSec?: number }
      | { type: 'limit'; reason: 'person_cap' | 'overall_ceiling'; message: string }
      | { type: 'repaired' }
      | { type: 'done' }
      | { type: 'error'; message: string }
    function encodeEvent(e: StreamEvent): string   // one JSON line
    function decodeEvents(chunk: string, carry: string): { events: StreamEvent[]; carry: string }
    ```
  - `lib/map/statements.ts`: `completeStatements(buffer: string): { complete: readonly string[]; rest: string }` (a statement is complete only when the parser accepts it and the line has ended); `splitByRoot(statements): { map: readonly string[]; panel: readonly string[] }` (statements reachable from the `MapCanvas` root versus the `Panel` root).
  - `lib/map/check-link.ts`: `checkLink(link: { from: NodeId; to: NodeId; recordRef: string; relationship: Relationship }, record: SourceRecord | null): { verdict: 'solid' } | { verdict: 'dashed'; why: string } | { verdict: 'dropped'; reason: 'record_not_on_file' | 'record_does_not_show_link' }`. `solid` only when the record exists **and** both endpoint identifiers appear in it (client id, registrant id, lobbyist id, bioguide or FEC id, or the bill number under `billMatches`). The model's own `solid` or `tier` value is ignored and rewritten.
  - `lib/map/check-stream.ts`: `checkStream(source: AsyncIterable<string>, deps: { lookup: (refs: readonly RecordRef[]) => Promise<ReadonlyMap<RecordRef, SourceRecord>>; maxNewNodes: number; existingNodeIds: ReadonlySet<string> }): AsyncIterable<StreamEvent>` — buffers text, emits only complete statements, rewrites each `MapLink`'s tier from `checkLink`, drops links that fail, drops new `MapNode`s past `maxNewNodes` (and links touching them) with `node_capped`.
  - `lib/map/merge.ts`: `type MapProgram = string`; `mergeMap(prev: MapProgram, incoming: readonly string[]): MapProgram` — uses `mergeStatements`, never removes a node or link already on the map, de-duplicates by node id and by `(from, to, recordRef)`, and rebuilds the `MapCanvas` root to list every node and link.

- [ ] **Step 1: Look up** `createParser`, streaming parse results and `mergeStatements` for `@openuidev/lang-core` 1.3.0 in Context7 (`/thesysdev/openui`).
- [ ] **Step 2: Write the failing tests.**
  - `merge.test.ts` (decision 001): for the Sonnet first-answer fixture cut at **every** character offset, `mergeMap('', completeStatements(prefix).complete)` parses without error and every link in it has both endpoints defined; at the full length the map has the same node set as the uncut reply.
  - `check-link.test.ts`: a link citing `lda:00000000-0000-0000-0000-000000000000` → `dropped` / `record_not_on_file`; a link from `bill:s1367-119` to `client:146969` citing `lda:3754d07c-…` → `solid`; the same filing cited for a link to `client:149483` (Paramount, not on that filing) → `dropped` / `record_does_not_show_link`; the Verizon filing `5892e365-…` cited for a link to `bill:s1367-119` → `dropped` (it names only H.R. 2794).
  - `check-stream.test.ts`: a tap fixture whose node is defined after a link that references it (forward reference) yields the link only after the node line is complete (data rule 10); with `maxNewNodes: 6` and a reply adding 8 new nodes, 6 pass and 2 `node_capped` events are emitted, and no emitted link touches a capped node; a link written with `solid: true` for a record that does not show it comes out dropped.
  - `events.test.ts`: `decodeEvents` across a chunk boundary in the middle of a JSON line returns the event once.
- [ ] **Step 3: Run** `npx vitest run tests/unit/map` — expected FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run** — expected PASS.
- [ ] **Step 6: Commit** `feat: streaming merge with server-side record check`.

---

### Task 12: Map components on React Flow

**Requirements:** R2, R3, R4. **Components:** `MapCanvas`, `MapNode`, `MapLink` (registered with OpenUI).

**Files:**
- Create: `components/map/MapCanvas.tsx`, `components/map/MapNodeView.tsx`, `components/map/MapLinkEdge.tsx`, `components/map/Legend.tsx`, `lib/map/layout.ts`, `lib/openui/library.ts` (map group only in this task)
- Test: `tests/unit/openui/map-library.test.tsx`, `tests/unit/map/layout.test.ts`, `tests/unit/components/map.test.tsx`

**Interfaces:**
- Consumes: domain types (Task 2), merge output (Task 11).
- Produces, as `defineComponent` entries with zod props (names from COMPONENTS.md):
  - `MapNode { id, kind, label, sublabel?, tier, state? }` — state `normal | selected | dropped`.
  - `MapLink { from, to, relationship, recordRef, tier, amountUsd?, amountLabel?, date? }`
  - `MapCanvas { nodes: MapNode.ref[], links: MapLink.ref[], focusNodeId?, layout?: 'free' | 'path' }`
  - `layout(nodes, links): ReadonlyMap<string, {x, y}>` using `@dagrejs/dagre`, left to right; positions of nodes already placed never move when new nodes arrive.
  - React Flow `onNodeClick` and keyboard Enter on a focused node call `onSelectNode(nodeId)` supplied through React context by the workspace (Task 19); clicking a solid link opens its record URL in a new tab; a dashed link opens its check (Phase 2 fills in the check screen; in Phase 1 a dashed link shows its `why` text).

Drawing (DESIGN.md, mockup 07): every node a square box, panel fill, 2px bone border, bold mixed-case title, kind tag beneath in Space Mono uppercase; lead nodes coral fill with `#171712` text; selected 2px coral border; dashed border for any tier other than `ground_truth`; dropped nodes and their links grey (`dim`) and still drawn. Links: 2px bone, solid for `ground_truth`, dashed 6 on 6 off otherwise, React Flow `step` edges for right-angle bends, label with `relationshipLabel` and the amount label. The legend (solid = one filed record; dashed = inferred, needs a check; coral outline = selected) is always on the canvas.

- [ ] **Step 1: Look up** React Flow 13 custom nodes, custom edges, `step` edges and keyboard accessibility in Context7; and `defineComponent` / `createLibrary` / `.ref` for `@openuidev/react-lang` 1.3.0.
- [ ] **Step 2: Write the failing tests.**
  - `map-library.test.tsx`: the library parses the saved Sonnet first-answer fixture (after `checkStream` with its record cache) into a `MapCanvas` whose node count equals the fixture's node definitions; the generated system prompt names `MapCanvas`, `MapNode`, `MapLink` and the rule "At most 12 new nodes per reply".
  - `layout.test.ts`: adding two nodes to a laid-out map leaves earlier positions unchanged.
  - `map.test.tsx` (Testing Library): a `ground_truth` link renders a solid path and its accessible name is "From <from label> to <to label>, <relationship label>, <amount label>"; a `tentative` link has `stroke-dasharray="6 6"`; each node is a focusable `button`; pressing Tab moves through nodes and Enter calls `onSelectNode`; a dropped node is still in the document.
- [ ] **Step 3: Run** — expected FAIL. **Step 4: Implement. Step 5: Run** — expected PASS.
- [ ] **Step 6: Commit** `feat: map components on React Flow, registered with OpenUI`.

---

### Task 13: Evidence components

**Requirements:** R4, R7; data rules 1, 4, 5, 6; rule 5. **Components:** `SourceChip`, `StatTile`, `Ledger`, `Timeline`, `FilingCard`, `CareerLine`, `PeerComparison`, `MemberCard`, plus two state components not in COMPONENTS.md's 41: `NoRecords` and `CouldNotCheck`.

**Files:**
- Create: `components/evidence/*.tsx` (one file each), additions to `lib/openui/library.ts`
- Test: `tests/unit/components/evidence/*.test.tsx`

**Interfaces:**
- Props follow COMPONENTS.md's key properties, with every figure carrying `sourceRef: RecordRef` and every claim a `tier`:
  - `SourceChip { sourceRef, label, date? }` — a real `a` element whose `href` is the cached record's own `url` (fetched through `get_filing`, Task 19), `target="_blank"`, `rel="noopener noreferrer"`. It never builds a URL from the ref.
  - `StatTile { value, unit, label, sourceRef }`; `Ledger { rows: {date, from, to, amountUsd, amountLabel, filedBy?, sourceRef}[], groupBy?, total? }`; `Timeline { events: {date, label, kind, sourceRef}[], highlightRange? }`; `FilingCard { filingRef, parts: {label, value, explain?}[] }`; `CareerLine { posts: {title, employer, from?, to?, sourceRef}[] }`; `PeerComparison { subject, peers, measure, unit }`; `MemberCard { member: {name, portraitUrl?, party, state, chamber, since}, committees, bills, received, moneyStatus }`.
  - `NoRecords { subject, source }` renders "No records found" with the source's name and draws nothing on the map. `CouldNotCheck { source, retryAfterSec? }` renders "Could not check <source>" and a Retry `button`.

- [ ] **Step 1: Write the failing tests.**
  - `ledger.test.tsx`: a total excludes rows labelled `on behalf of` (decision 012) and shows them in a separate "subcontracts, not counted" group; every amount shows its label ("whole filing, all issues").
  - `member-card.test.tsx` (Review Focus 5): `moneyStatus: 'appointed_no_campaign_records'` renders "appointed; no campaign records" and no "$0" anywhere; the portrait slot has alt text with the member's name.
  - `ledger.test.tsx`: a donation shown from both sides renders two rows labelled "Filed by the committee" and "Filed by the campaign" (data rule 5).
  - `states.test.tsx`: `NoRecords` and `CouldNotCheck` render different text; `CouldNotCheck` has a Retry button; neither renders the other's wording.
  - `source-chip.test.tsx`: the `href` equals the record's stored `url`; an FEC ref never links to lda.gov (the mockup 01 slip).
  - An axe check (`vitest-axe`) on each component passes, and computed text colours meet 4.5:1 against `panel`.
- [ ] **Step 2: Run** — expected FAIL. **Step 3: Implement** to mockups 01, 03, 04 and 08. **Step 4: Run** — expected PASS.
- [ ] **Step 5: Commit** `feat: evidence components and the no-records and could-not-check states`.

---

### Task 14: Testing components, near matches and the entity picker

**Requirements:** R12, R13, R14; decisions 009, 016; rules 3, 6. **Components:** `LeadCard`, `CheckSteps`, `VerdictChip`, `TierChip`, `NearMatch`, `EntityPicker`.

**Files:**
- Create: `components/testing/*.tsx`, `components/controls/EntityPicker.tsx`, `lib/leads/near-match.ts`, additions to `lib/openui/library.ts`
- Test: `tests/unit/components/testing/*.test.tsx`, `tests/unit/leads/near-match.test.ts`

**Interfaces:**
- Consumes: `Lead`, `CheckDef`, `CheckOutcome`, `runCheck` (Task 10).
- Produces:
  - `LeadCard { leadId, headline, patternName, evidenceRefs, status }` — opens with the line "Rule these out first" above its `CheckSteps`, as mockup 02 does, and carries the fixed footer "This screen shows records and dates. It does not say why anyone acted, or that anything was improper."
  - `CheckSteps { leadId, steps: {id, question, state, resultText?, evidenceRefs?}[] }` — a step with state `not_run` and `settledBy: 'code'` shows a "Run check" `button` that calls OpenUI's `Mutation("run_check", {leadId, checkId})`; a `needs_you` step shows "Needs you" with the evidence and two buttons, "Rules it out" and "Does not rule it out", which call the same mutation with `personAnswer`. The count line reads "<n> of <m> checked".
  - `VerdictChip { status, reason? }` — "Holds: no check ruled it out", "Dropped: <reason>", "Open".
  - `NearMatch { a, b, sharedFields, differingFields, evidence: 'both_filings_agree' | 'one_filing' | 'name_only' }` with Confirm, Reject and Leave open buttons that call `Mutation("resolve_near_match", …)`.
  - `EntityPicker { name, candidates: {nodeId, label, detail, sourceRef}[] }` sets `$selectedEntity`.
  - `lib/leads/near-match.ts`: `resolveNearMatch(db, {investigationId, a, b, decision: 'confirm' | 'reject' | 'open', evidenceRefs}): Promise<void>` — `confirm` writes an `edges` row with relationship `same_as`, tier `corroborated` and the evidence refs; it never rewrites either node's identifiers.

- [ ] **Step 1: Write the failing tests.**
  - `lead-card.test.tsx`: a lead with status `dropped` stays rendered, greyed, with the dropping check's question and result text; the footer text is present.
  - `check-steps.test.tsx`: clicking "Run check" calls the mutation once and shows the returned result text; a `needs_you` step has no "Run check" button.
  - `entity-picker.test.tsx` (Review Focus 2): given the three Fivetran client ids 70608, 73516, 76086, it renders three choices and no merged label.
  - `near-match.test.ts` (PGlite): `confirm` adds one `same_as` edge and leaves both nodes unchanged; `reject` adds no edge and records the rejection; a second `confirm` for the same pair adds no second edge.
  - `near-match-card.test.tsx`: the evidence wording is "Both filings agree", "One filing" or "Name search only", matching decision 016.
- [ ] **Step 2: Run** — expected FAIL. **Step 3: Implement** to mockups 02, 03 and 09. **Step 4: Run** — expected PASS.
- [ ] **Step 5: Commit** `feat: lead, check, verdict and near-match components`.

---

### Task 15: People, prompts, the person switch and the call sheet

**Requirements:** R1, R8 (thin), the reporter's call sheet. **Components:** `AskBox`, `PersonSwitch`, `CallSheet`, plus `Panel`, `Stack`, `TextBlock` (layout).

**Files:**
- Create: `lib/openui/persons.ts`, `lib/openui/prompts.ts`, `components/controls/AskBox.tsx`, `components/controls/PersonSwitch.tsx`, `components/outputs/CallSheet.tsx`, `components/workspace/Panel.tsx`
- Test: `tests/unit/openui/persons.test.ts`, `tests/unit/openui/prompts.test.ts`, `tests/unit/components/call-sheet.test.tsx`

**Interfaces:**
- Consumes: the map, evidence and testing entries already in `lib/openui/library.ts`.
- Produces:
  - `type Person = 'reporter' | 'student' | 'advocacy' | 'company' | 'broadcast'`
  - `libraryFor(p: Person): Library` — Phase 1 builds `reporter` (map, evidence, testing, `CallSheet`) and `broadcast` (map, evidence with a `large` variant: nothing under 28px at 1080p, figures up to 88px, no forms or editors). `student`, `advocacy` and `company` return the reporter library in Phase 1 and are marked not built in `PersonSwitch`.
  - `promptFor(kind: 'first_answer' | 'panel' | 'tap_map', p: Person): string` — `generateSystemPrompt` from the person's library, plus the rules list from Phase 0's `scripts/phase0/mdl/library.mjs` (records-and-dates wording, no invented IDs, `NoRecords` when the records hold nothing, identifiers only, leads paired with checks), plus: `first_answer` asks for map then panel in one reply with at most 12 new nodes; `tap_map` is the nodes-only tap text from `scripts/phase0/mdl/tap.mjs` (`NODES_ONLY`) with at most 6 new nodes; `panel` writes only the side panel for the selected node, composed by the node-kind defaults in COMPONENTS.md.
  - `PersonSwitch` lists all five people as real radio inputs bound to `$person`; the three not built show "Not built yet" and are disabled, with the text visible (not only greyed).
  - `CallSheet { contacts: {name, role, facts: {text, sourceRef}[], phone?, phoneSourceRef?}[] }` — every fact row has a `SourceChip`; a contact with no record-backed fact is not shown.
  - `AskBox` — a labelled `input` and a Submit `button`; accepts a question, bill number, name or pasted text up to 6,000 characters and says so when longer.

- [ ] **Step 1: Write the failing tests.**
  - `persons.test.ts`: `libraryFor('broadcast')` has no `AskBox`-style input components and no editor; `libraryFor('reporter')` includes `CallSheet`; the broadcast library's evidence entries use the large variant.
  - `prompts.test.ts`: `promptFor('tap_map','reporter')` contains "at most 6 new nodes" and no `Panel` component description; no prompt contains "Acme", "Sen. Example" or "Harbor Street"; every prompt contains "lobbied on" and the instruction to use `NoRecords`.
  - `call-sheet.test.tsx`: each fact renders its source link; a contact whose facts array is empty is not rendered.
  - `person-switch.test.tsx`: five radio inputs, labels Reporter, Student, Advocacy, Company, Broadcast (the mockup 10 slip fixed).
- [ ] **Step 2: Run** — expected FAIL. **Step 3: Implement. Step 4: Run** — expected PASS.
- [ ] **Step 5: Commit** `feat: per-person libraries, prompts, person switch and call sheet`.

---

### Task 16: Model calls, Autofix and the daily caps

**Requirements:** R1, R2; decisions 004, 007, 010, 014; data rule 9. **Components:** none.

**Files:**
- Create: `lib/model/gateway.ts`, `lib/model/autofix.ts`, `lib/limits/config.ts`, `lib/limits/spend.ts`, `lib/limits/guest.ts`
- Test: `tests/unit/model/*.test.ts`, `tests/unit/limits/*.test.ts`

**Interfaces:**
- Produces:
  - `streamChat(req: { model: 'anthropic/claude-sonnet-5.5' | 'google/gemini-3.8-flash'; messages: ChatMessage[]; fetchImpl?: typeof fetch }): AsyncIterable<string>` — POST `https://ai-gateway.vercel.sh/v1/chat/completions` with `stream: true` and `reasoning_effort: 'low'`, header `Authorization: Bearer <AI_GATEWAY_API_KEY>`, yielding content deltas from the SSE stream (the request shape Phase 0's `scripts/phase0/mdl/run.mjs` `call()` used, now streamed). Anthropic system blocks carry `cache_control: {type: 'ephemeral'}` (Phase 0: a third off Sonnet's cost).
  - `repair(req: { question: string; broken: string; errors: readonly OpenUIError[] }): Promise<string>` — POST `https://api.thesys.dev/v1/autofix` with `THESYS_API_KEY`, request shape from `scripts/phase0/mdl/autofix.mjs`; trims `question` so the payload before the generation stays under 8,000 characters and never includes records (data rule 9).
  - `config.ts`: `GUEST_DAILY_REPLIES`, `USER_DAILY_REPLIES`, `GUEST_OVERALL_DAILY_CENTS`, `COST_CENTS = { first_answer: 25, panel: 4, tap_map: 1, repair: 2, tool: 0 }` — values from "Before Task 1" item 3 (changed by decision 020).
  - `spend.ts`: `charge(db, who: { kind: 'guest'; id: string } | { kind: 'user'; id: string }, what: keyof typeof COST_CENTS, today?: string): Promise<{ ok: true } | { ok: false; reason: 'person_cap' | 'overall_ceiling'; message: string }>` — atomic upsert on `spend_daily`; guests count against both their own row and the `guest:*` overall row.
  - `guest.ts`: `guestId(cookies): { id: string; setCookie?: string }` — an httpOnly, `SameSite=Lax`, one-year cookie `ss_guest` holding a random UUID.
  - Messages, shown as written: person cap "You've used today's free answers. They reset at midnight Eastern." Overall ceiling "Second Source has reached today's limit for guests. Signing in will lift it once sign-in is built; it resets at midnight Eastern."

- [ ] **Step 1: Look up** the AI Gateway chat-completions streaming format and cache-control support in Context7 (Vercel AI Gateway docs).
- [ ] **Step 2: Write the failing tests.**
  - `gateway.test.ts` (fake fetch): the request body has `reasoning_effort: 'low'` and `stream: true`; SSE `data:` lines split across chunks yield the content in order; `[DONE]` ends the stream; a 429 throws an error that names the gateway, not the key.
  - `autofix.test.ts`: a 20,000-character question is cut so the JSON before the generation is under 8,000 characters; the body contains no `lda:` or `fec:` refs from a records argument (there is no records argument).
  - `spend.test.ts` (PGlite, Review Focus 3): the 31st guest reply of a day returns `person_cap` with the exact message; when the overall guest row reaches the ceiling, a fresh guest gets `overall_ceiling`; a new `today` resets both; a `user` is never stopped by the guest ceiling.
- [ ] **Step 3: Run** — expected FAIL. **Step 4: Implement. Step 5: Run** — expected PASS.
- [ ] **Step 6: Commit** `feat: gateway streaming, Autofix repair and daily caps`.

---

### Task 17: The eve agent and the ask route

**Requirements:** R1, R2, R3 (panel half), R7; decisions 001, 014, 017. **Components:** composes all registered components through the prompt.

**Files:**
- Create: `agent/agent.ts`, `agent/instructions.md`, `agent/hooks/choose-model.ts`, `agent/tools/search_lobbying.ts`, `get_filing.ts`, `get_bill.ts`, `get_member.ts`, `get_committee_money.ts`, `get_links.ts`, `run_hunts.ts`, `get_lead.ts`, `app/api/ask/route.ts`, `proxy.ts`
- Modify: `next.config.ts` (wrap in `withEve`)
- Test: `tests/unit/agent/tools.test.ts`, `tests/unit/api/ask.test.ts`, `tests/unit/api/proxy.test.ts`

**Interfaces:**
- Consumes: source clients and cache (Tasks 3 to 5), `runHunts`/`raiseLeads` (Tasks 9, 10), `promptFor` (Task 15), `checkStream`, `encodeEvent` (Task 11), `charge`, `guestId`, `repair` (Task 16).
- Produces:
  - eve tools, each a thin `defineTool` over the shared `lib/` function with a zod input schema and a description written for the model. Every tool writes the records it fetched to the cache and returns them with their refs; a `could_not_check` result is returned as such, never as an empty list. `run_hunts` runs the six hunts over the filings already fetched for the investigation and returns leads with their checks.
  - `agent/instructions.md`: the prompt from `promptFor` for the request's kind and person, written at build time by a script (`npm run agent:prompt`), so the agent's instructions and the parser's library never drift apart. A test asserts the file matches `promptFor` output.
  - `choose-model.ts`: a `turn.started` hook choosing `anthropic/claude-sonnet-5.5` for `first_answer` and `google/gemini-3.8-flash` for `panel`, at low reasoning (property names checked against Context7 `/vercel/eve` before writing).
  - `POST /api/ask` body `{ kind: 'first_answer' | 'panel'; person: Person; investigationId?: string; question?: string; nodeId?: string }` → `200` NDJSON stream of `StreamEvent`. Steps in order: validate the body with zod (`400` on failure); `charge` (on refusal, one `limit` event then `done`); create or reuse the investigation for this guest; open the eve session turn server to server with header `x-internal-token: EVE_INTERNAL_TOKEN`; pipe its text through `checkStream` with `maxNewNodes: 12` for `first_answer`; on a parse error the renderer would report, call `repair` once and pipe the repaired text through `checkStream` again, emitting `repaired`; persist the merged map to `investigation_nodes`; end with `done`.
  - `proxy.ts`: any request to `/eve/*` without the correct `x-internal-token` gets `403`.

- [ ] **Step 1: Look up** in Context7 (`/vercel/eve`, version 1.11.0): `withEve`, `defineTool`, `defineHook` and `turn.started`, model and reasoning settings in `agent.ts`, and how a server opens a session turn and reads its stream (`/eve/v1/session`); and whether `eveAdapter` (in `@openuidev/react-headless`) already parses that stream. Use `eveAdapter` if it does; otherwise a small parser in `app/api/ask/route.ts`.
- [ ] **Step 2: Write the failing tests.**
  - `tools.test.ts`: `search_lobbying` with a fake source that returns `could_not_check` returns `{status: 'could_not_check', source: 'lda'}`; with `none` returns `{status: 'none'}`; every returned record has a `ref` that is now in the cache.
  - `ask.test.ts` (eve session faked with the Sonnet first-answer fixture): the response is NDJSON; the first `statements` event arrives before the fake stream ends; a link in the fixture rewritten to cite a non-existent record produces `link_dropped`; an invalid body returns 400; a refused `charge` yields exactly one `limit` event and no `statements`.
  - `ask.test.ts` (Review Focus 1): a fake session reply built from `anthropic_claude-sonnet-5.5_effort-low_r1_5-no-records.txt`, asked about "S. 99999", produces no `MapNode` with id `bill:s99999-119` in any `statements` event, and the panel statements contain `NoRecords` with the source name.
  - `proxy.test.ts`: `/eve/v1/session` without the header → 403; with the right header → passed through.
- [ ] **Step 3: Run** — expected FAIL. **Step 4: Implement. Step 5: Run** — expected PASS.
- [ ] **Step 6: Live smoke test.** With `npm run dev`, send one real first answer: `curl -N -X POST localhost:3000/api/ask -H 'content-type: application/json' -d '{"kind":"first_answer","person":"reporter","question":"Who lobbied on the NO FAKES Act in 2026?"}'`. Expected: `statements` events within 3 s, then `done`; no `link_dropped` for records the prefetch cached. Paste the event counts (not the records) into the task report. Cost about $0.05.
- [ ] **Step 7: Commit** `feat: eve agent with typed tools and the checked ask route`.

---

### Task 18: The tap route

**Requirements:** R3; decisions 014, 015, 017. **Components:** none new.

**Files:**
- Create: `app/api/tap/route.ts`, `lib/map/tap-context.ts`
- Test: `tests/unit/api/tap.test.ts`, `tests/unit/map/tap-context.test.ts`

**Interfaces:**
- Consumes: `get_links` logic and cache (Tasks 5, 17), `promptFor('tap_map', …)` (Task 15), `streamChat` (Task 16), `checkStream` (Task 11), `charge`, `guestId` (Task 16).
- Produces:
  - `tapContext(db, nodeId: NodeId, existing: MapProgram): Promise<{ records: readonly SourceRecord[]; messages: ChatMessage[] }>` — the tapped node's records from the cache (fetching through the source clients on a miss), and the messages Phase 0's tap test sent: the existing map program, the records, and the tap text naming the node.
  - `POST /api/tap` body `{ person: Person; investigationId: string; nodeId: string; map: MapProgram }` → NDJSON `StreamEvent`s with target `map` only: `charge('tap_map')`; `streamChat` with Gemini; `checkStream` with `maxNewNodes: 6` and `existingNodeIds` from `map`; `done`.
  - The browser starts `/api/tap` and `/api/ask {kind: 'panel', nodeId}` at the same moment (Task 19); neither waits for the other.

- [ ] **Step 1: Write the failing tests.**
  - `tap-context.test.ts`: for `client:146969` the records include `lda:3754d07c-…`; a node id with no records returns an empty list and the messages say so, so the model can answer with no new nodes.
  - `tap.test.ts` (fake `streamChat` replaying `google_gemini-3.8-flash_effort-low_tap-nodesOnly_r1.txt`): every `statements` event has target `map`; no event re-adds a node already in `map`; at most 6 new node ids appear across all events.
- [ ] **Step 2: Run** — expected FAIL. **Step 3: Implement. Step 4: Run** — expected PASS.
- [ ] **Step 5: Commit** `feat: map-first tap route with record check`.

---

### Task 19: The workspace

**Requirements:** R1, R2, R3, R4, R7, R8 (thin); mockup 01. **Components:** wires `MapCanvas`, the panel library, `AskBox`, `PersonSwitch`, `Legend`.

**Files:**
- Create: `components/workspace/Workspace.tsx`, `components/workspace/TopBar.tsx`, `lib/workspace/use-investigation.ts`, `app/api/tools/[name]/route.ts`, `lib/workspace/tool-provider.ts`
- Modify: `app/page.tsx`
- Test: `tests/unit/workspace/use-investigation.test.ts`, `tests/unit/api/tools.test.ts`, `tests/e2e/workspace.spec.ts`

**Interfaces:**
- Consumes: everything above.
- Produces:
  - `useInvestigation()` — React state holding `{ investigationId, person, map: MapProgram, panel: string, selectedNodeId, pending: { tap: number; panel: number }, notices: StreamEvent[] }`, updated immutably from `decodeEvents`. Actions: `ask(question)`, `tap(nodeId)` (fires `/api/tap` and `/api/ask` panel together, and aborts the previous panel request if a new tap arrives), `setPerson(p)` (re-requests only the panel, kind `panel`, for the selected node, the thin R8 switch), `retry(source)`.
  - `POST /api/tools/[name]` for the reads and writes the screens call through OpenUI's `toolProvider`: `get_filing`, `get_lead`, `get_links`, `run_check`, `resolve_near_match`. Each validates its args with zod and returns JSON; names outside this list get 404.
  - `toolProvider` — the function map passed to the panel `Renderer`, calling those routes.
  - Layout to mockup 01: 64px top bar (wordmark "SECOND SOURCE" in Archivo Black, `AskBox`, `PersonSwitch` as "Viewing as"), map two-thirds with the legend and a "Map · n nodes · n leads" line, panel one-third at 480px with 24px padding and actions pinned to the bottom. The map `Renderer` gets `response={map}` and the map library; the panel `Renderer` gets `response={panel}`, `libraryFor(person)` and `toolProvider`. `could_not_check` events render `CouldNotCheck`; `limit` events render the message from Task 16 in the panel; `link_dropped` events increase a visible "n lines not drawn: no matching filing" count.

- [ ] **Step 1: Write the failing tests.**
  - `use-investigation.test.ts` (Review Focus 4): two `tap` calls in a row where the second arrives before the first branch finishes leave every node id once in `map`, keep both branches' nodes, and leave `selectedNodeId` and the panel on the second node; the first panel request's `AbortSignal` is aborted.
  - `use-investigation.test.ts`: a `limit` event mid-tap keeps every node already merged and adds none after it.
  - `tools.test.ts`: `run_check` with a valid lead and check returns the outcome and updated lead; an unknown tool name returns 404; bad args return 400.
  - `workspace.spec.ts` (Playwright, with `/api/ask` and `/api/tap` served from recorded fixture streams via `page.route`): typing the demo question shows the first map node within 2 s of the first event; tapping a node shows a new branch and a different panel; the whole page passes `@axe-core/playwright` with no serious or critical violations; Tab reaches every map node and Enter opens its panel.
- [ ] **Step 2: Run** — expected FAIL. **Step 3: Implement. Step 4: Run** `npm test && npm run e2e` — expected PASS.
- [ ] **Step 5: Screenshot check.** Take a 1440×900 screenshot of the workspace on the fixture streams and compare it side by side with `docs/design/mockups/01-workspace-map-and-organization.png`. List every difference in the task report; fix those that break DESIGN.md.
- [ ] **Step 6: Commit** `feat: workspace with streaming map, composed panel and tool provider`.

---

### Task 20: The demo path on live records, measured

**Requirements:** R1 to R4, R7, R8 (thin), R11 to R14, the call sheet; the checks named in decisions 008, 014 and 015. **Components:** all of the above.

**Files:**
- Create: `tests/e2e/demo-path.spec.ts`, `docs/PHASE-1-RESULTS.md`
- Modify: `docs/SCENARIO-RESULTS.md` (a dated note pointing to the measured tap and panel times), decision 015's "How we'll know" stays as written; results go in `docs/PHASE-1-RESULTS.md`

**Interfaces:**
- Consumes: the running app against the Neon `dev` branch with the prefetched demo thread.

- [ ] **Step 1: Write** `demo-path.spec.ts`, which follows the demo timeline in the design spec: type a sentence about who started lobbying on the NO FAKES bills; wait for the map; tap a lobbying firm and record the panel's component names; tap S. 4591 and assert its panel uses different components (R7); open a lead and assert its first visible text is "Rule these out first" (rule 6); run a code-settled check and assert the lead shows "Dropped" with its reason and stays on the map; find a lead whose checks all answer without ruling it out (with the person answering any "Needs you" step) and assert "Holds: no check ruled it out"; assert a near-match card is shown and the two names are still two nodes (R14); ask for the call sheet and assert every row has a source link whose `href` is a filing URL (lda.gov, fec.gov or congress.gov); switch to Broadcast and assert the map's node count is unchanged and the panel re-renders in the large variant.
- [ ] **Step 2: Run it live** against `npm run dev` with real keys: `npx playwright test tests/e2e/demo-path.spec.ts --headed`. Expected PASS. Cost: about one first answer, six taps with panels, and a call sheet, roughly $0.15.
- [ ] **Step 3: Measure** over five taps on the demo map: first new box time and total time for the map branch, and arrival time of the panel relative to the branch (decisions 014 and 015 targets: first box under 3 s, branch under 8 s, panel within a few seconds of its branch). Count invalid replies and repairs.
- [ ] **Step 4: Write** `docs/PHASE-1-RESULTS.md` in plain English: what ran, the measured times against each target, which leads dropped and held and by which checks, any target missed, and what was not checked. If no code-settled check drops a lead on the demo thread, say so plainly; do not stage one.
- [ ] **Step 5: Commit** `test: demo path on live records, with measured tap and panel times`.

---

### Task 21: Code review of the phase

**Requirements:** KICKOFF step 5 (code review per phase). **Components:** all.

- [ ] **Step 1:** Run superpowers:requesting-code-review over `git diff main...phase-1-demo-slice`, with the reviewer given this plan, the PRD's data rules and CLAUDE.md's product rules. Fix every critical and high finding; list medium ones fixed or deferred, with the reason.
- [ ] **Step 2:** Run the security review over the routes (`/api/ask`, `/api/tap`, `/api/tools/*`, `proxy.ts`): input validation, the eve guard, no keys in logs or responses, cookie flags.
- [ ] **Step 3:** `npm run typecheck && npm test && npm run build && npm run e2e` — all PASS; CI green on the branch.
- [ ] **Step 4:** Report to Tarik with superpowers:finishing-a-development-branch. A preview deployment on Vercel is outward-facing: ask before creating one.

---

## Requirement coverage

| Requirement | Tasks |
|---|---|
| R1 plain-language start | 15 (AskBox, prompts), 17, 19, 20 |
| R2 streaming map | 11, 12, 17, 19, 20 |
| R3 tap to go deeper | 11, 18, 19, 20 |
| R4 record-backed links | 3, 4, 5, 11, 12, 13, 20 |
| R7 screen fits the node | 13, 14, 15 (node-kind defaults in the panel prompt), 17, 20 |
| R8 screen fits the person (thin) | 15, 19, 20 |
| R11 leads from patterns | 6, 7, 8, 9, 10, 17 |
| R12 checks run on tap | 10, 14, 19, 20 |
| R13 holds or dropped | 10, 14, 20 |
| R14 no name-only merges | 2 (node ids), 11 (check-link), 14, 20 |
| Call sheet | 15, 20 |

Requirements R5, R6, R9, R10, R15 to R21 are in later phases (`docs/plans/README.md`). Parts of their components exist after this phase (`MapLink` dashed lines, `NoRecords`), but their acceptance criteria are tested in their own phases.
