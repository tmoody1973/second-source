# 015: A tap writes only the new map boxes and lines; the side panel is its own request

Date: December 14, 2026. Changes how R3 ("tap to go deeper") is built. Decision 001 still holds: the model writes the map and the app checks it.

**Decision.** A tap sends two requests at the same moment. The first asks only for the new MapNode and MapLink statements and the updated MapCanvas, at most 6 new nodes. The second writes the side panel for the tapped node. The map does not wait for the panel.

**Why this came up.** The tap tests showed that all three models write at about the same speed (155 to 180 tokens a second), and the wait is set by how much they write. A tap that also wrote the panel ran to about 2,100 tokens on Sonnet. A nodes-only tap cut Sonnet from 13.7 s to 8.5 s, and Gemini to 3 to 7 s, with 9 of 9 replies valid.

**Options.**
- **A. Map first, panel as a second request at the same time.** Fast map growth on every model tested. Costs: two requests per tap, so a little more credit, and the panel can arrive after the map.
- **B. One request writes both.** Simpler. Taps stay at 9 to 14 s.
- **C. The app draws record-backed boxes itself before the model answers.** Probably the fastest, but changes decision 001 and was not tested.

**What we chose and why.** A, chosen by Tarik on Claude's recommendation.

**What we gave up.** Two requests per tap. The parallel panel request has not been tested yet; the first build session measures it.

**How we'll know if this was right.** The panel for a tapped node arrives within a few seconds of its map branch, and both pass the record check. If the panel request turns out slow or invalid, revisit option C.

**What actually happened.**

