# 041. Pressing a stat tile or a bar lights only the solid lines its own filings back, and the boxes they join

**Decision.** In the side panel, each stat tile and each bar is a toggle button (a button that stays pressed until pressed again). Pressing one asks the map to show that figure's filings. The map then:
- lights every solid line whose own filing is one the figure is counted from, and the two boxes it joins;
- lights an in-house box (a company that files for itself) when its own filing is one of them;
- dims everything else to a quarter of its strength;
- never lights a dashed line, even when it names one of the same filings, because nothing filed backs a dashed line yet (rule 1);
- says in words, above the key, what is lit: "Shown on the map: 4 of the 6 filings behind $740,000, Reported income and expenses, as 4 lines joining 5 boxes. Esc clears." When none of the figure's filings is drawn, it says so and dims nothing.

Pressing the same figure again, the map's Clear button, or Escape clears it. Opening another box, or a new panel, clears it too. While a figure is lit, hovering a box lights nothing else. Broadcast's large tiles are read on air and stay plain text. The rule lives in one pure function, `figureLit` in `lib/map/figure-lit.ts`.

**Why this came up.** Task 30b, item 6: a reader sees "$740,000 across 6 filings" and cannot tell which lines on the map it means. At stake: if the map lit more than the figure's own filings (every line from the same firm, say, or a dashed guess), it would suggest a figure covers records it does not. That would break rule 1, and in a story that is a wrong number.

**Options.**
1. *Light only the solid lines whose filing is one of the figure's, and their boxes (chosen).* Cost: some filings behind a figure are not drawn (a box over the limit, a family member folded away), so the lit part can be smaller than the figure. The status line says "4 of the 6", so this is said, not hidden.
2. *Light every box the figure's filings name, drawn line or not.* Cost: a box can light with no line to show why, and a reader cannot tell which filing put it there.
3. *Open a list of the filings instead of changing the map.* Cost: the filings are already listed under the figure as links; the point of the task is to see them on the map.

**What we chose and why.** Claude chose option 1, as the brief asked ("Only highlight links backed by those filings"). Lighting a box because a line on its own filing reaches it is the same test the map already uses for a solid line, so no new rule is invented. Tarik has the final say.

**What we gave up.**
- *Lines that are not drawn.* A figure counted from filings whose boxes are folded away or over the limit lights less than it adds up. The status line gives both counts.
- *Hover while lit.* Hovering a box does nothing until the figure is cleared, so the lit set means one thing at a time.
- *A dashed line on the same filing.* It stays dim even when it names one of the figure's filings, until its checks pass.

**How we'll know if this was right.**
- `tests/unit/map/figure-lit.test.ts`: a figure lights only the solid lines on its filings and their boxes; a dashed line on the same filing stays dark; "1 of the 2" and "All 2" read as they should; a figure with nothing drawn lights nothing.
- `tests/unit/components/map.test.tsx`: boxes off the figure's filings are dimmed, its own are not, the status line says what is lit, and Clear clears it.
- `tests/unit/workspace/figure-focus.test.tsx`: a second press, Escape, another box or a changed panel each clear it.
- `tests/unit/components/evidence/figure.test.tsx`: tiles and bars are buttons with aria-pressed (the attribute that tells a screen reader a toggle is on), and the filing links stay outside them.
- No reader asks why a lit line is not one of the figure's filings.

**What actually happened.**
