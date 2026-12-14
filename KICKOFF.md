# Kickoff prompt

Paste everything below the line into Claude Code as your first message.

---

You are picking up Second Source, a map-first investigation tool for money in politics, built on OpenUI with a Vercel eve agent. It is an entry for the Application track of the Burn The Chat buildathon. Entries close December 20, 2026, and the entry needs a public repository and a demo video of about one minute that shows OpenUI running live.

Use the Superpowers skills for all of this work. If they are not installed, stop and tell me to run `/plugin install superpowers@claude-plugins-official`.

## Step 1: read, in full, before anything else

Read every one of these files completely. Do not skim and do not summarise from the headings.

1. `CLAUDE.md`
2. `docs/HANDOFF.md`
3. `docs/PRD.md`
4. `docs/COMPONENTS.md`
5. `docs/SCENARIOS.md`
6. `docs/design/DESIGN.md`
7. `docs/PLAIN-ENGLISH.md`
8. Every PNG in `docs/design/mockups/`, then the matching HTML for exact spacing and colour values

Then read the outside material the product is built on:

- OpenUI documentation at https://www.openui.com and the repository https://github.com/thesysdev/openui
- The buildathon brief at https://www.burnthechat.com/
- https://github.com/latentrace/toolkit, especially `wt/sources/lda/lda_hunts.py`, the pattern library and its kill checks, and the graph format
- https://github.com/latentrace/follow-the-money
- Vercel eve documentation

When you have finished, tell me in five lines or fewer what the product is and what the judges score, so I can see you read it.

## Step 2: brainstorm with me

Use the `superpowers:brainstorming` skill. The concept, requirements, components and look are already decided, so do not reopen them. Brainstorm what is still open, one question at a time:

- The open questions listed in `docs/HANDOFF.md`
- Anything in the docs that contradicts the OpenUI or eve documentation you just read
- The smallest slice that makes a strong one-minute demo, and what to build after it

Do not cut scope because of time estimates. Plan the full PRD and order it; I will decide what to drop if we run short.

## Step 3: Phase 0, scenario testing, before any application code

Do the work in `docs/SCENARIOS.md`. Start with `node scripts/scenarios.mjs`. The script is a starting point that has never been run, so fix it against each service's documentation where it fails, and record what you changed.

Write the results to `docs/SCENARIO-RESULTS.md`: for each scenario, the exact request, what came back, pass or fail, and what it means for the design. Then stop and show me the results. Do not build any screen until I have read them and said to continue. If a scenario fails, propose a change to the PRD; do not quietly work around it.

## Step 4: write the plan

Use `superpowers:writing-plans` to write the implementation plan to `docs/plans/`. Follow the build order in `docs/HANDOFF.md` unless Phase 0 gives a reason to change it, and say so if it does. Every task names the requirement numbers it covers (R1 to R21) and the components it builds. Show me the plan and wait for approval.

## Step 5: build

Work in a git worktree (`superpowers:using-git-worktrees`). Execute the plan with `superpowers:subagent-driven-development`, or `superpowers:executing-plans` if I ask to stay in one session. Use `superpowers:test-driven-development` for every tool, data mapper and check. Use `superpowers:systematic-debugging` when something breaks. Before you tell me anything is done, use `superpowers:verification-before-completion` and show me the evidence. Ask for review with `superpowers:requesting-code-review` at the end of each phase.

Build the interface to match `docs/design/DESIGN.md` and the mockups. Register every component in `docs/COMPONENTS.md` with OpenUI; the model composes screens from that library and nothing else.

## Rules that hold throughout

- Follow `CLAUDE.md`.
- If a document here disagrees with what a live service or official documentation does, the service wins. Tell me, then update the document.
- Never invent a record, a name, an amount or a link between two things. If a source returns nothing, the screen says so.
