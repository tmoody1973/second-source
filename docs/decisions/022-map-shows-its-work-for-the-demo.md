# 022: The map shows its work: code drawer, draw-in, receipts on hover, money as line weight

Date: December 17, 2026

**Decision.** Four additions to the map before entries close: a drawer that shows the OpenUI Lang as it streams in, boxes and lines that draw in as they arrive, a card with the filing when you hover a line, and line thickness that follows the reported dollars.

**Why this came up.** With three days left, Tarik asked how the map could better show what OpenUI does for the judges. The map worked but looked static: the streaming, which is the interesting part, was invisible, and the filing behind a line was one click away on a new site.

**Options.**
- **A. Leave the map, spend the time on the video.** No risk; the OpenUI part stays something we assert.
- **B. These four.** Each is small to medium and sits on things already built. Costs most of a day with review.
- **C. These four plus a Cmd+K command menu on boxes.** More impressive if it works, and the most likely to break.

**What we chose and why.** B, chosen by Tarik from Claude's list of five. Claude had recommended the first three.

**What we gave up.** More code to review and more that can go wrong on camera, this close to the deadline. Line thickness can only reflect dollars a filing reports, so lines with no amount stay thin, which could be misread as small.

**How we'll know if this was right.** In the recorded one-minute video, someone who has never seen the app can tell the interface is being generated live and that a line comes from a government filing, without narration.

**What actually happened.**
