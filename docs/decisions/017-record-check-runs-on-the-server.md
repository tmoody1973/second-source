# 017: Every model reply passes through our own server route, which checks each map line against its record before the browser sees it; taps call the model directly

Date: December 14, 2026. Builds on decisions 001, 014 and 015.

**Decision.** The browser never talks to the agent or the model directly. It calls two routes in the app. `/api/ask` (first answers and side panels) forwards the request to the eve agent and reads its reply as it streams. `/api/tap` (the map branch of a tap) calls the model through the AI Gateway directly, with the tapped node's records already in the request. Both routes cut the reply into complete statements, look up the record each `MapLink` names, check that the record really shows both ends of the link, and only then pass the line on. The app, not the model, decides whether a line is solid.

**Why this came up.** Decision 001 says the app checks every link against a record, but not where. If the check ran in the browser, someone could skip it by calling the agent's own address, and the browser would need every record to hand. Separately, decision 015's fast tap (3 to 7 s on Gemini) was measured with the records sent in the request. Routing a tap through the agent adds at least one round of tool calls before the first box, which Phase 0 did not measure.

**Options.**
- **A. One server route per request type does the check; taps skip the agent.** The check cannot be skipped, and it can look records up in the cache at its own pace. Taps keep the speed Phase 0 measured. Costs: a small proxy between the browser and eve, and a block on the agent's own address so nobody calls it directly.
- **B. Everything goes through the agent; the check runs in the browser.** Least code. The check can be skipped, and taps pay for the agent's tool round.
- **C. Everything goes through the agent; the check runs on the server.** One path for every request. Taps are slower by an unmeasured amount.

**What we chose and why.** A, Claude's call, for Tarik to confirm when reviewing the Phase 1 plan. It is the only option where rule 1 ("a solid line is one filed record") is enforced in a place the person using the app cannot get around, and it keeps the tap speed that decisions 014 and 015 rest on.

**What we gave up.** The tap's map branch does not use the agent's tools, so the app has to collect the tapped node's records itself before asking the model. Two code paths reach the model instead of one. The proxy adds a few milliseconds per statement.

**How we'll know if this was right.**
- A request sent straight to the agent's address from outside the app is refused.
- A test reply naming a record that is not on file, or a record that does not show both ends of its link, draws no solid line.
- On the demo map, a tap's first new box arrives in under 3 s (decision 014's target).

**What actually happened.**
