# Second Source build plans

Written December 14, 2026, after Phase 0 (`docs/SCENARIO-RESULTS.md`) and decisions 001 to 016. The design is `docs/superpowers/specs/2026-12-14-second-source-design.md`; requirements are R1 to R21 in `docs/PRD.md`.

Nothing here is cut or marked optional. This is an order (decision 008). Tarik decides what, if anything, is dropped.

## How the plans are split

Each phase has its own plan, written in full when the phase before it has been built and reviewed, so each plan builds on code that exists rather than code that is guessed. Phase 1 is written in full now. Phases 2 to 10 are listed below with the requirements and components each one carries, so the whole PRD is ordered before any code is written.

| Phase | Plan | Requirements | Components (from `docs/COMPONENTS.md`) |
|---|---|---|---|
| 1. Demo slice | [`2026-12-14-phase-1-demo-slice.md`](2026-12-14-phase-1-demo-slice.md) | R1, R2, R3, R4, R7, R8 (thin), R11, R12, R13, R14, and the reporter's call sheet | MapCanvas, MapNode, MapLink, AskBox, PersonSwitch, SourceChip, StatTile, Ledger, Timeline, FilingCard, CareerLine, PeerComparison, MemberCard, LeadCard, CheckSteps, VerdictChip, TierChip, NearMatch, EntityPicker, CallSheet, NoRecords and CouldNotCheck (two state components added to the 41, Phase 1 Task 13) |
| 2. Inferred lines and size | written after Phase 1 | R5, R6 | MapLink (dashed, opens its check), BranchCluster |
| 3. Dials and unlike screens | written after Phase 2 | R9, R10 | DateRange, Threshold, MoneySourceToggle, CompanyListEditor, MoneyFlow, StatementVsMoney, FilingDiff |
| 4. Web context | written after Phase 3 | R21 | CoverageList, the "already reported?" check (Exa) |
| 5. Downloads and remaining outputs | written after Phase 4 | R18 | ExportMenu, Memo, CitationList, OnePager, SelfAuditReport, ReconcileTable, TargetBoard (uses confirmed PAC joins only, decision 011), Explainer |
| 6. Saved investigations | written after Phase 5 | R15 | Clerk sign-in, `users`, `orgs`, `pins`, the `nodes`/`edges`/`investigation_nodes` tables from the PRD data model |
| 7. Watches and daily queue | written after Phase 6 | R16, R17 | WatchForm, QueueCard, home screen, eve schedules, nightly lobbying sync |
| 8. Presentation mode | written after Phase 7 | R19 | PathView, Storyboard, large-type variants, lock for air |
| 9. Practice case | written after Phase 8 | R20 | Harbor Street case (fictional names only), Explainer, practice-case banner |
| 10. Polish and submission | written after Phase 9 | all | Every screen against the mockups, eve evals, the one-minute video, the public post tagging @openuidev |

Phase 1 also lays the ground every later phase uses: the source clients, the record cache, the six ported lobbying screens, the program checker, the streaming merge, the spend cap and CI.

## How the build runs

KICKOFF step 5: in a git worktree, with subagent-driven development (`superpowers:subagent-driven-development`), test-driven development, systematic debugging, verification before completion, and a code review at the end of each phase. Each task is one subagent and one review.
