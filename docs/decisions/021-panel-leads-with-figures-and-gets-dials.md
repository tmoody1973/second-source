# 021: The side panel leads with figures, and gets dials that re-filter it

Date: December 17, 2026

**Decision.** Each kind of tapped box gets a panel recipe that opens with headline numbers, then a table or timeline, with individual filings last. The panel also gets a date range and a minimum-amount slider that re-filter it on screen. The numbers are calculated by code from the filings; the model chooses the layout.

**Why this came up.** Tarik looked at a real panel three days before entries close and asked whether it showed what OpenUI can do. It didn't: it was the same filing card repeated, with no numbers, while the mockups lead with big figures, a source-linked table and a peer chart. "Interface fit" is one of the three scores, and most of the richer components were already built and unused.

**Options.**
- **A. Recipes only.** Mostly prompt work, low risk. Better screenshots, nothing interactive for the video.
- **B. Recipes plus the dials from the mockup.** The strongest moment for a one-minute video. Pulls Phase 3 work forward and could take a day of the three left.
- **C. Leave it and go to deploy and video.** No risk to the deadline; weakest on interface fit.

**What we chose and why.** B (recipes first, then dials), chosen by Tarik. Claude had recommended A first and deciding on the dials after seeing it.

**What we gave up.** Time before December 20 that could have gone to rehearsing and recording. Phase 3 work now lands ahead of Phase 2.

**How we'll know if this was right.** On live records, a tapped firm and a tapped bill open with different headline figures and no panel is filing cards only. Dragging a dial changes the rows and figures with no model call. Every headline figure can be recomputed from the filings it cites.

**What actually happened.**
