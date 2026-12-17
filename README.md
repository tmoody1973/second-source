# Second Source: handoff package

Second Source is a map-first investigation tool for money in politics. It is an entry for the Application track of Burn The Chat, the OpenUI buildathon. Entries close December 20, 2026.

This folder is everything Claude Code needs to plan and build it. Nothing here is application code yet.

## How to start

1. Make a new, empty git repository and copy this folder's contents into its root.
2. Copy `.env.example` to `.env.local` and fill in the keys you have.
3. Open Claude Code in the repository.
4. Install Superpowers if you have not: `/plugin install superpowers@claude-plugins-official`
5. Paste the whole of `KICKOFF.md` as your first message.

## What is in here

| Path | What it is |
| --- | --- |
| `KICKOFF.md` | The first prompt to paste into Claude Code |
| `CLAUDE.md` | Standing rules for every session in this repository |
| `docs/HANDOFF.md` | What is decided, what is open, what is unverified, and the build order |
| `docs/PRD.md` | Requirements R1 to R21, stack, data model, sources and keys, test scenarios |
| `docs/PLAIN-ENGLISH.md` | The product explained without jargon; use it for copy and the demo script |
| `docs/COMPONENTS.md` | The 41 OpenUI components, their props, state, reads, writes and actions |
| `docs/SCENARIOS.md` | Phase 0: the tests to run against live records before any screen is built |
| `docs/design/DESIGN.md` | The brutalist visual system: colours, type, borders, rules |
| `docs/design/mockups/` | 11 mockups as standalone HTML and PNG |
| `scripts/scenarios.mjs` | A starter script for the Phase 0 source checks (Node 20 or later, no dependencies) |
| `.env.example` | Every environment variable the PRD names |

## Read this before trusting anything

- The mockups use invented names and sample numbers. They are a design reference, not data.
- `scripts/scenarios.mjs` has been syntax-checked only. It has not been run, because the session that wrote it had no keys and no access to these hosts. Only the lda.gov filters in it were confirmed earlier, through a web reader.
- `docs/HANDOFF.md` lists every claim that is still unverified. Phase 0 exists to settle them.

## Credit

The investigation method and the lobbying screens come from the [Latent Trace toolkit](https://github.com/latentrace/toolkit). Its code is Apache-2.0 and its documentation is CC BY 4.0. Ported files keep the upstream licence notice; see `NOTICE`. Second Source does not use the Latent Trace mark.

News search runs on [Exa](https://exa.ai), reached through [Monid](https://monid.ai), which also reads articles with TinyFish and Firecrawl for "Check against the filings".
