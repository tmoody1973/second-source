# 024. The map lays itself out in columns, with no layout library

**Decision.** The map places its boxes with a small layout we wrote (`lib/map/layout.ts` and `lib/map/route.ts`), one column per kind of box, instead of a general graph-layout library.

**Why this came up.** The map was one tall stack. Lines from many boxes merged into a shared rail (one vertical stretch several lines ran along), so you could not tell which line ended where, and the bill the person asked about sat at the far right. Task 24 asked for a map a reporter can read: bill first, then organizations, then lobbying firms, then lobbyists, and no two lines sharing a stretch. If we got this wrong the map would keep looking like a wiring fault, and a solid line, which promises one filed record, would be hard to trace back to its filing.

**Options.**
1. *Keep dagre* (the general layout library we used). It is free and small, but it places boxes by its own rules and draws lines to one shared point on each side of a box, which is the merging problem itself.
2. *Switch to elkjs* (a more capable layout library that can give every line its own attachment point). It solves the routing, but its bundled build is 1.6 MB before compression (elkjs 0.12.2, `lib/elk.bundled.js`), all of it downloaded by the browser, and it decides the box order itself, so ranking organizations by dollars and keeping boxes still while a stream adds more would mean working against it.
3. *Write the layout ourselves.* The map's shape is fixed: four kinds, left to right. That is a few hundred lines we have to own and test, and it will not handle a shape we have not planned for.

**What we chose and why.** Option 3, Claude's call within Task 24a. The columns, the dollar ranking (the same counting rules as the side panel), the in-house merge, the folded lobbyists and the "boxes hold still while streaming" rule are all ours anyway; a library would only have placed boxes we then had to re-place. Each line gets its own attachment points and its own vertical channel between columns, and lines fanning out of one box are ordered so they never cross. dagre is removed.

**What we gave up.** A general layout. A map whose links run backwards (a firm to a bill, an organization straight to a lobbyist) gets a plain detour through the free rows between boxes, not a clever route. Any new kind of box needs a column decided by hand in `columnOf`. Showing the top six organizations means any past six sit behind a "+ N more" control, and a firm drawn only for them is hidden with them (on the recorded first answer, two of eight organizations and two of four firms).

**How we'll know if this was right.** On the live NO FAKES map at 1440 by 900, a reporter can follow every line from the bill to its organization and on to its firm without hovering; the unit test that counts line crossings on a fan stays at zero; and no screenshot from Task 29 (streaming) or Task 32 (column-by-column reveal) shows a box jumping across the map.

**What actually happened.**
