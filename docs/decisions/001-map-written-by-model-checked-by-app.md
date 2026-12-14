# 001: The model writes the map, and the app checks every line against a record

Date: December 14, 2026

**Decision.** The model writes each map node and link as OpenUI Lang, every link names the record it rests on, and the app draws a link only if that record is in the cache. Finished lines appear on the map while the reply is still streaming.

**Why this came up.** The docs assumed that tapping a node would stream new branches onto the map. OpenUI's built-in way of adding to an existing screen ("edit mode", where the model sends only the new lines) merges them only after the reply ends, and OpenUI's hosted Gateway switches edit mode off. Separately, if the model writes map lines freely, nothing stops it from writing a line that no filing backs, which would break the product's first rule: a solid line is one filed record.

**Options.**
- **A. The model writes nodes and links; the app checks them.** Strongest "interface fit" story, since the map really is OpenUI output. Costs one piece of custom code: a merge that adds finished lines as they arrive, plus a check that drops any link whose record is not on file.
- **B. The map comes from data; the model only chooses the view.** No way to draw an unbacked line, and taps are fast. But the model composes less, so the "map grows from the model" moment is weaker in the demo.
- **C. The map is plain React; only the side panel is OpenUI.** Least work. Gives away interface-fit points with the judges.

**What we chose and why.** A, chosen by Tarik on Claude's recommendation. It keeps the whole workspace as OpenUI output, which is what the Application track scores, and the record check makes rule 1 something the code enforces rather than something the model is asked to respect.

**What we gave up.** We own a custom streaming merge instead of OpenUI's tested one, and we cannot use the Gateway's own prompt builder for map replies, because it drops edit mode. A bug in the merge could show a half-built map mid-stream.

**How we'll know if this was right.**
- A test feeds the merge a reply cut off at every possible point, and the map never shows a broken state.
- A test feeds a link with a made-up record ID, and no line is drawn.
- In the demo, new branches visibly arrive one by one after a tap.

**What actually happened.**

