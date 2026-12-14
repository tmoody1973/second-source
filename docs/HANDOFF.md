# Handoff: where Second Source stands

Written December 12, 2026. Nothing has been built. This file says what is decided, what is open, what is unverified, and the order to build in.

## The product in three sentences

You type one name, bill, company or question. A map grows from it, where every solid line is a filed public record, and tapping any node opens a side panel that the model composes from a fixed library of OpenUI components. When the tool notices something unusual it raises a lead, shows the ordinary explanations that could rule it out, and lets you test each one until the lead holds or is dropped.

## The hackathon

| Item | Detail |
| --- | --- |
| Event | Burn The Chat, the OpenUI buildathon, https://www.burnthechat.com/ |
| Track | Application: build something useful on OpenUI |
| Judged on | Usefulness, interface fit, and polish, each scored 1 to 5 |
| Entries close | December 20, 2026 |
| Must submit | Name, one-line description, track, repository link, a demo video of about one minute showing OpenUI running live, and a public post on X or LinkedIn tagging OpenUI |
| The brief's warning | It must not be a chat window with a few components dropped in |

Interface fit is where this entry is meant to win: the map and every side panel are OpenUI output, with controls bound to shared variables.

## Decided

- **Name:** Second Source.
- **Shape:** map on the left, OpenUI side panel on the right, no chat transcript.
- **People:** reporter, student, advocacy staffer, company, and a broadcast team using presentation mode.
- **Requirements:** R1 to R21 in `PRD.md`.
- **Components:** 41 in five groups, in `COMPONENTS.md`.
- **Look:** brutalist, in `design/DESIGN.md`, with 11 mockups.
- **Agent:** Vercel eve with typed tools.
- **Component base:** shadcn/ui with Tailwind.
- **Web context:** Exa is part of the core build, always labelled and always tentative.
- **Demo subject:** lobbying on AI legislation in 2026.

## Settled in the brainstorm (December 14, 2026)

Each has an entry in `docs/decisions/`; the full design is `docs/superpowers/specs/2026-12-14-second-source-design.md`.

1. Who pays: free during judging, with daily caps; guests can try it without signing in (decisions 007, 010).
2. Demo lead: the reporter, with a short person switch at the end (decision 006).
3. No Python worker: the six lobbying screens are ported to TypeScript (decision 002).
4. Model: picked by a three-model test in Phase 0 (decision 003).
5. Senate votes: senate.gov's own vote files, joined through congress-legislators (decision 005).
6. Latent Trace: a note is drafted in `docs/outreach/latent-trace-note.md` for Tarik to send.
7. Output repair: OpenUI Autofix, only when a reply breaks (decision 004).

Also settled: the model writes the map and the app checks every link against a record (001); the demo slice is built first (008); how a lead gets its verdict (009).

## Verified so far

These came from live calls to lda.gov on December 12, 2026, made without a key and through a web reader that saw only the first part of each response. Repeat them directly.

- 3,987 lobbying filings in 2026 mention artificial intelligence.
- 290 of those are new registrations.
- The past-government-job field is populated: seven lobbyists in the first ten results listed prior posts.
- Results repeat the same filing once per activity, so de-duplicate by filing ID.
- Registrations carry no dollar amounts.
- Filters confirmed to work: `client_name`, `registrant_name`, `lobbyist_name`, `filing_year`, `filing_period`, `filing_type`, `client_state`, `lobbyist_covered_position`, `filing_specific_lobbying_issues`. Unknown filters are silently ignored and return everything, so check the count after every new filter.
- Page size caps at 25. Without a key the limit is 15 requests a minute; with one, 120.

## Not verified: Phase 0 must settle these

- The lobbyists' own donation reports endpoint returned a server error on the one attempt.
- OpenFEC and Congress.gov have not been called at all. Endpoint names in the PRD are from memory.
- Whether the Congress.gov member record includes a portrait link and committee assignments. If committees are missing, the usual source is the public congress-legislators dataset on GitHub.
- Whether the toolkit's Python runs on Linux. Its README says Linux is untested.
- Whether React Flow works cleanly as a registered OpenUI component.
- The exact OpenUI Lang syntax in `COMPONENTS.md`. The sketch there was written from the documentation, not run.
- Exa's request format and current pricing.
- Whether any of the first 150 OpenUI Cloud credit slots remain.
- The fonts and colours in `design/DESIGN.md` were chosen from two screenshots of a reference site, not read from its code.

## Known competitors

The plain join of lobbying, donations and bills already exists in several products, among them Legis1, BallotBase, YourRepRecord, Open America, GovGreed, Congress Tracker AI, LegiStorm and Quorum. Second Source does not compete on having the data. It competes on the map, the generated side panels, and the disproving checks.

## Build order

Do not treat this as a list to cut from. It is an order.

Decision 008 changes this order: the demo slice comes first (R1–R4, R7, a thin R8, R11–R14 and the reporter's call sheet), so a thin person switch and one output move ahead of web context. The full order is in the design document.

| Phase | What | Covers |
| --- | --- | --- |
| 0 | Scenario testing against live sources; results written up and reviewed | `SCENARIOS.md` |
| 1 | Repository, Next.js, Clerk, Neon schema, eve agent skeleton, one typed tool per source, record cache | Stack, data model |
| 2 | OpenUI renderer, library registration, the map components, the ask box, growing the map from one tap | Map group, controls |
| 3 | Evidence components for organization, lobbyist, firm, member, committee and bill, with shared variables | Evidence group |
| 4 | Leads and checks: the six lobbying screens, check steps, verdicts, near matches | Testing group |
| 5 | Web context through Exa: coverage list and the "already reported?" check | R21 |
| 6 | Outputs: pin, memo with citations, exports, call sheet, one-pager, self-audit | Output group |
| 7 | Person switch and the per-person libraries; explainers; the practice case | People |
| 8 | Watches, schedules and the daily queue | Watches |
| 9 | Presentation mode, storyboard and lock for air | Broadcast |
| 10 | Polish against the mockups, evals, the demo video, the submission post | Judging |

## Keys

Environment names are in `.env.example`. The four record sources are free. Get the lda.gov key first: it raises the rate limit eightfold and every lobbying test depends on it.
