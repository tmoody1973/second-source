# Second Source: build design

Date: December 14, 2026. Status: approved by Tarik, December 14, 2026.

This document records what the kickoff brainstorm settled. It sits on top of `docs/PRD.md`, `docs/COMPONENTS.md`, `docs/design/DESIGN.md` and `docs/HANDOFF.md`, which stay the source for requirements, components and look. Where this document and those disagree, this one is newer, and the disagreement is listed under "Document updates owed".

## Intent

Second Source turns one sentence into a map of public money-in-politics records. Every solid line is one filing you can open. The side panel is composed by the model for whatever was tapped and for the person asking. When something looks unusual, the app raises a lead that opens with the ordinary explanations that could rule it out, and every lead ends as "holds" or "dropped".

It is an entry in the Application track of Burn The Chat, the OpenUI buildathon. Judges score usefulness, interface fit and UX polish, 1 to 5 each. The brief warns: "It is not a chat window with a few components dropped in."

## Goals

- All 21 requirements in `docs/PRD.md` (R1 to R21), in the order under "Build order" below. Tarik decides what, if anything, is dropped.
- A one-minute demo video that follows a reporter on real records (decision 006).
- A public repository, credit to Latent Trace, and a live public post tagging @openuidev before December 20, 2026, 11:59 PM PT.

## Non-goals this week

- Payments and paid seats (decision 007).
- Any record source beyond lda.gov, OpenFEC, Congress.gov, GovInfo, senate.gov vote files, the congress-legislators ID dataset, and Exa for web context.

## Anti-goals (a failure even if it works)

- A chat transcript anywhere in the product.
- A solid line without a filed record behind it, or a web result drawn as a solid line.
- Two records merged on a name match alone.
- Any wording that states or implies motive, intent or wrongdoing.
- Any invented record, name, amount or link in the app. Acme AI and Sen. Example belong to the mockups and the practice case only.
- Use of the Latent Trace mark (logo). The name is used for credit; the mark needs their written permission.

## Constraints

- The eight product rules in `CLAUDE.md`.
- Deadline: December 20, 2026, 11:59 PM PT. Voting closes December 21.
- Licences: ported toolkit code keeps its Apache-2.0 notice and says it was changed; text from the toolkit's documents and pattern library keeps CC BY 4.0 attribution.
- Look: `docs/design/DESIGN.md` and the mockups in `docs/design/`. Square corners everywhere. Text contrast at least 4.5 to 1.
- No screens until `docs/SCENARIO-RESULTS.md` exists and Tarik has read it.

## Decisions taken

Each has a full entry in `docs/decisions/`.

| # | Decision | Made by |
|---|---|---|
| 001 | The model writes map nodes and links as OpenUI Lang. Each link names its record ID, and the app draws a link only if that record is in the cache. Finished lines land while the reply streams, through our own merge. | Tarik, on Claude's recommendation |
| 002 | Port the six lobbying screens (`lda_hunts.py`) and the filing flattener (`lda_parse.py`) to TypeScript. The real Python is the answer key in tests. | Tarik, on Claude's recommendation |
| 003 | Pick the model by a three-model test in Phase 0: `anthropic/claude-sonnet-5.5`, `openai/gpt-6-luna-fast`, `google/gemini-3.8-flash`. | Tarik, on Claude's recommendation |
| 004 | Use our own model and instructions through Vercel AI Gateway. Send a broken reply to OpenUI's Autofix API only when the renderer reports it broken. | Tarik, on Claude's recommendation |
| 005 | Senate votes come from senate.gov's XML vote files. Senators are joined through congress-legislators on their Senate member ID. | Claude, after live checks; Tarik may overrule |
| 006 | The reporter leads the demo, with a five-second person switch near the end. | Tarik, on Claude's recommendation |
| 007 | Free during judging, with a daily cap per person on model replies and web searches. | Tarik, on Claude's recommendation |
| 008 | The demo slice comes first, then the rest in the order below. A thin person switch and one output move ahead of web context. | Tarik, on Claude's recommendation |
| 009 | Each kill check ends as rules it out, does not rule it out, or needs you. One that rules it out drops the lead; "Holds: no check ruled it out" only when all have run. The model never gives a verdict. | Tarik, on Claude's recommendation |
| 010 | Guests can use it without signing in, with a cookie cap and an overall daily ceiling; sign-in adds a larger cap and saving. Amends 007. | Tarik, on Claude's recommendation |

Two smaller calls were made by Claude and can be changed:

- **Kill checks.** Leads use the toolkit's own kill checks from its pattern library, replacing the "first checks" in `COMPONENTS.md` where they differ (four of six).
- **Outreach.** A note to Latent Trace is drafted at `docs/outreach/latent-trace-note.md`. Tarik sends it himself.

## How it works, in order

1. **The person types one sentence.** The ask box sends it to the eve agent, which starts a session at `POST /eve/v1/session`.
2. **The agent calls its tools on the server.** It calls lda.gov, OpenFEC, Congress.gov, GovInfo, the senate.gov vote files, and the TypeScript lobbying screens. Every record that comes back is written to a record cache in Neon Postgres, keyed by its source and its own ID (for lda.gov, the `filing_uuid`).
3. **The agent streams OpenUI Lang back.** OpenUI Lang is the line-by-line screen language OpenUI renders. The browser reads eve's stream, through `eveAdapter` or a small parser of our own, and hands the text to OpenUI's `<Renderer>`. There is no `AgentInterface` and no transcript.
4. **The map and the panel are both OpenUI output.** The map is React Flow, registered as an OpenUI component. `MapNode` and `MapLink` statements each name a record ID. A checker drops any link whose record is not in this investigation's cache and logs it as an error; no line is drawn (decision 001).
5. **A tap grows the map.** Tapping a node sends an action to the agent. The agent replies in edit mode, sending only new statements. Our merge adds each statement as soon as it is complete, rather than waiting for the reply to end.
6. **Panels read and write data without the model.** Data reads (`Query`) and writes (`Mutation`) in a panel run in the browser through the renderer's tool list. They point at Next.js routes that share code with the agent's tools. Moving a date range or a threshold re-runs a read with no new model call (R9).
7. **Broken output gets repaired.** If the renderer reports a reply as broken, that one reply goes to Autofix, and the repaired version replaces it (decision 004).
8. **Spend is capped.** Every model reply and web search counts against a daily cap: per browser cookie for guests, per account once signed in, and an overall ceiling across all guests. At a cap, the screen says so (decisions 007 and 010).
9. **Leads come from the ported screens.** Each lead lists its kill checks. Tapping a check runs it and shows the records. Code settles the checks the records can answer; the rest show "needs you" with the records, and the person marks them. One check that rules it out drops the lead, and the reason stays visible. "Holds: no check ruled it out" appears only when every check has run (decision 009).

## Build order (decision 008)

**Demo slice first:** R1, R2, R3, R4, R7 (firm, bill and lead screens first), R8 (a thin person switch), R11 (all six screens), R12, R13, R14, and one output (the reporter's call sheet).

The minute it builds toward:

```
0:00  Reporter types one sentence about who started lobbying on AI bills
0:05  Map grows while the agent works; solid lines are filings
0:15  Tap a firm → its panel; tap a bill → a different panel
0:25  A lead appears, opening with what could rule it out
0:32  Tap a check → it runs → "dropped", with its reason
0:40  A second lead holds; a near-match name stays unmerged
0:48  The reporter's call sheet, every row with its filing link
0:55  Switch person → same map, side panel re-composed for broadcast
```

The real case the video follows is picked after Phase 0, from whichever scenario records hold up.

**Then, in order:**

1. R5 dashed inferred lines; R6 collapsing past about 40 nodes
2. R9 live dials; R10 three unlike screens
3. R21 Exa web context
4. R18 downloads and the remaining outputs
5. R15 saved investigations
6. R16 watches; R17 daily queue
7. R19 presentation mode
8. R20 practice case
9. Polish against the mockups, evals, video, post

## Phase 0 additions

Phase 0 runs `scripts/scenarios.mjs` (A1 to A10), Part B and Part C as `docs/SCENARIOS.md` says. The decisions add:

- **A11.** Does the Thesys key work on Autofix, and how long does one repair take? (004)
- **The model test.** The same five requests to the three models. It measures parse failures, time to the first line, total time, cost per reply, and any record ID named that is not in the cache. (003)
- **The answer key.** Run the real `lda_hunts.py` on Tarik's Mac against live lda.gov filings, and save its output for the parity tests. (002)
- **The Senate join.** Every senator in a 2026 vote file resolves to exactly one bioguide ID. (005)
- **Cost of one reply.** Feeds the daily cap. (007)

## Document updates owed

The live service wins over our documents. Done December 14, 2026, after approval, for `COMPONENTS.md`, `PRD.md`, `HANDOFF.md` and the `.env.example` comment. Two exceptions: the key variable keeps its name until Phase 0 check A11, because the PRD also links a Vercel Connect page for OpenUI Cloud that is not yet checked; and the mockups are left as drawn, with their two slips (the FEC-0003 link in 01, four people in the PersonSwitch kit) recorded here and fixed in the built screens.

- `COMPONENTS.md`: reads and writes run in the browser through the renderer's tool list, not as eve tools; custom inputs bind with `reactive()` and `useStateField`, so `DateRange($dateFrom, $dateTo)` needs a name prop; node kinds use square shapes only; the component count is 41; CallSheet belongs to the reporter; the first checks become the toolkit's kill checks.
- `PRD.md`: the Python worker becomes a TypeScript port; "Twenty requirements" becomes twenty-one; Senate votes come from senate.gov; "OpenUI Cloud" becomes OpenUI Gateway with Autofix.
- `.env.example`: `OPENUI_CLOUD_API_KEY` becomes `THESYS_API_KEY`. Tarik's `.env.local` is renamed only with his go-ahead.
- `HANDOFF.md`: open questions 1 to 7 answered as above; the build order changes as in decision 008.
- Mockup 01: the FEC-0003 source link points to lda.gov.
- The PersonSwitch kit mockup shows four people; the product has five, including Broadcast.

## Settled after the builder check

- **The Phase 0 gate (answered by the kickoff).** No application code of any kind until `docs/SCENARIO-RESULTS.md` is written and Tarik has read it. The schema, record cache, source tools and the port all wait. Only the throwaway scripts in `scripts/phase0/` run before then. After that comes the plan, then Tarik's approval, then the build. The schedule depends on how quickly Tarik reviews.
- **The call sheet (answered).** The call sheet belongs to the reporter, as the kit mockup says ("For reporters: who to ask for comment").
- **The demo's last ten seconds (Claude's call).** The order swaps: the call sheet comes at 0:48, and the person switch is the final beat at 0:55. The switch goes to Broadcast, and the thin version re-composes only the side panel in large type. `PathView` and the rest of presentation mode stay with R19.
- **FEC data in leads (Claude's call).** The six ported lobbying screens are the six patterns R11 asks for. The toolkit's pattern library says the peer-anomaly and one-shot-whale shapes also fit donations to a committee, but the toolkit does that by hand, not in code. So the same two ported functions also run on FEC receipts. That needs no second port and no second answer key. FEC records otherwise enter through LD-203 contribution reports, member FEC IDs and checks.

## Left to the builder

- Map layout inside React Flow (the algorithm and the spacing), within `DESIGN.md`.
- The record cache's exact columns, as long as each row carries its source, its native ID and its filing URL.
- Whether to use `eveAdapter` or a small parser of our own for eve's stream.
- How the streaming merge is built, as long as it passes the tests in decision 001.
- Cap values, set from Phase 0's cost numbers and confirmed with Tarik.

## Known unknowns

These are carried from `HANDOFF.md` and checked in Phase 0:

- Whether React Flow works cleanly as a registered OpenUI component.
- Whether the `COMPONENTS.md` OpenUI Lang sketch parses.
- Exa's request format.
- Whether any of the first 150 OpenUI credit slots remain.
- The full Rules panel on burnthechat.com, which our page fetch did not return.
