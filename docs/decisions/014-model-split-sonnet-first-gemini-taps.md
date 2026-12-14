# 014: Claude Sonnet 5.5 writes first answers, Gemini 3.8 Flash writes taps, both at low thinking

Date: December 14, 2026. Settles the choice decision 003 set up.

**Decision.** Every request uses `reasoning_effort: "low"`. First answers (a new question, a new person) go to `anthropic/claude-sonnet-5.5`. Taps (go deeper on a node) go to `google/gemini-3.8-flash`, using the nodes-only tap in decision 015.

**Why this came up.** The first model test, at default thinking, found all three models equally reliable but taps far too slow: 24 s on Sonnet and 27 s on Gemini. Follow-up tests in `docs/SCENARIO-RESULTS.md` ("Follow-up: making a tap fast") showed that low thinking and a tap that writes only map boxes make taps fast on most models.

**Options.**
- **A. Sonnet for first answers, Gemini for taps.** Sonnet drew a 12-node first map every time, with the first box on screen at 1.4 s, for about $0.05 a reply. Gemini taps took 3 to 7 s for 3 to 6 new boxes at about $0.005. Costs: two models to prompt and test, and the agent must route by request type.
- **B. Gemini for everything.** One model, the cheapest. Its first maps had 8 to 12 nodes, not always the full map.
- **C. Sonnet for everything.** The best maps. Taps take about 8.5 s, because Sonnet thinks about 500 tokens before writing even at its lowest setting.
- **D. Luna for taps** (Claude's first suggestion). About 2 s, but only 2 to 3 new boxes a tap, so the map grows thinly.

**What we chose and why.** A, chosen by Tarik on Claude's recommendation. It pairs the fullest first map with the fastest tap that still adds a useful branch.

**What we gave up.** Simplicity: two models, two prompts, two sets of tests. The tests were small (15 records, three runs each) and ran with one user at a time. Each model had one invalid reply in 15 at low thinking (a stray node, a missing card), which the app's check and Autofix must catch.

**How we'll know if this was right.** On the demo map, a tap shows its first new box in under 3 s and finishes in under 8 s. Invalid replies stay at or under 1 in 15, and none reaches the screen unrepaired. Credit spent per investigation stays inside decision 007's cap.

**What actually happened.**

