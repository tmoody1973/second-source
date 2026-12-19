# 039. A bill map draws up to 12 organization boxes in rank order, at most 3 records a family, keeps its text at the 12px floor, and lets a person answer a similar-name line

> **Amended by decision 040:** the cap is now 14 organization boxes and 2 records a family (`MAP_ORG_CAP`, `FAMILY_MAX`), so the seven named CHIPS families fit. A hidden similar-name line is now announced, and a different answer after a reload says plainly which answer stands.

**Decision.** Seven changes, from Tarik's rulings of 2026-12-18, which replace parts of decision 038:
- *The cap counts organization boxes only.* A bill map draws up to 12 client-record boxes (a client record is one company's or group's entry on the lobbying forms; one company can have several, one per firm it hires). Outside firms do not count toward the 12. Name families (records whose names match once case, punctuation and endings such as Inc are set aside) are taken in rank order. A family with more than 3 records shows the 3 that name the bill on the most forms. Its last drawn box carries a note: "N more records with similar names not drawn". The list never stops at a family that does not fit. It fills the 12 in rank order and cuts the last family short. The numbers are two constants, `MAP_ORG_CAP` and `FAMILY_MAX`, in `lib/bill/rank.ts`.
- *Text stays at the 12px floor.* A ranked map that fits on screen at reading zoom (zoom 1, where text is drawn at its set size) is fitted whole. A bigger one opens at reading zoom on its top-left corner: the bill and the top of the ranking. The rest is a pan away, and the Fit map button never zooms out below reading zoom either.
- *Saved copies keep the rank.* Each ranked box's rank and family counts are written by the server into that box's own statement (the line of map code that draws it), after the record check. A saved or shared copy replays those statements, so it is ordered by rank without the stream's ranked notice.
- *Plain words.* Everyone's status line no longer calls client records "organizations". It reads "The 12 companies and groups on the forms (the same company can appear more than once), ranked by …". Official keeps "client records".
- *Each box and line has its own accessible name* (the name a screen reader announces). Where a name repeats, a box adds "client record 213615" and a line adds its filing period and the end of its form's id.
- *A person can answer a similar-name line.* The dashed line's receipt has three buttons, Same organization, Not the same and Leave open, reachable by keyboard. They use the panel's existing near-match tool (`resolve_near_match`) with a new optional flag, `displayOnly`. The answer is saved as this investigation's decision row, and no app-wide "same as" link is written. A confirm keeps both boxes and the dashed line, and the line then says "You marked these as one organization, for this map's display only". A reject hides that line; both boxes stay.
- *The family line in the panel.* Opening a box of a family with more than one record shows "7 filings across 4 client records with similar names. Each client record is its own box; no shared ID shows they are one organization." Plain: "forms", "records", "company". A family's sum appears only with that label.

**Why this came up.** Decision 038's cap counted the bill and every firm, so the stored H.R. 4346 list drew only Intel and Xcel. Tarik asked for breadth: the top families present, readable, still under rule 3 (names never merge on a name match alone). Saved copies were ordered by dollars again, Everyone's wording called client records "organizations" (which suggests they are one company each), and several boxes shared one screen-reader name. At stake: a map of the CHIPS Act that leaves out the chip makers, or one that is readable only as a thumbnail.

**What the stored list draws now** (`tests/fixtures/lda/bill-lists/hr4346-117.json`, `tests/unit/bill/rank.test.ts`):

| Boxes | Family | Records drawn | Not drawn |
|---|---|---|---|
| 1–3 | Intel | 3 of 4 | 1 |
| 4 | Xcel Energy | 1 of 1 | 0 |
| 5–7 | Business Roundtable | 3 of 5 | 2 |
| 8–9 | Edison Electric Institute | 2 of 2 | 0 |
| 10–12 | TSMC Arizona | 3 of 3 | 0 |

**The ruling's target list does not fit these numbers.** The ruling asked for Intel, Xcel, Business Roundtable, Edison Electric Institute, TSMC Arizona, Applied Materials and Texas Instruments to be present. With 12 boxes and up to 3 records a family, the first five families use all 12. Drawing Applied Materials (3 more) and Texas Instruments (2 more) needs 17 boxes, or a family limit of 2 (which gives Intel 2, Xcel 1, Business Roundtable 2, EEI 2, TSMC 2, Applied Materials 2, Texas Instruments 1 = 12). Claude kept the numbers the ruling gave and reports the conflict for Tarik to choose: change `MAP_ORG_CAP` to 17, or `FAMILY_MAX` to 2.

**Options.**
1. *12 organization boxes, 3 a family, floor wins (chosen).* Cost: for H.R. 4346 the map shows five families, not seven, and with the bill and 8 outside firms it holds 21 boxes, which can be taller than the screen at reading zoom; then the lower part needs a pan.
2. *Fit every box on load, as decision 038 did.* Cost: 21 boxes can need a zoom near 0.5, where 12px text is drawn at about 6px, under the floor in DESIGN.md.
3. *A new "map decision" record for the similar-name answer.* Cost: a new table and a migration, which the job ruled out; the near-match table already holds a per-investigation answer for a pair.

**What we chose and why.** Tarik made the rulings: the organization-box cap, 3 a family with the note, the floor over fitting everything, rank in the statements, the plain wording, unique names, and the confirm or reject on the line for display only. Claude chose the details:
- the family's drawn records are its top 3 by the same rank key, and the note sits on the last one drawn;
- the server, not the model, writes the rank and family counts, and strips any the model writes;
- a too-big ranked map opens on the layout's top-left corner;
- the line's own form is the filing behind the person's answer;
- the confirm writes no app-wide link (the `displayOnly` flag), so another investigation never sees it.

**What we gave up.**
- *Two of the seven named families* on the H.R. 4346 map, until Tarik picks one of the two numbers above.
- *The whole map at a glance.* A ranked map larger than the screen shows its top first; the bottom is a pan away.
- *A remembered answer after a reload.* The answer is saved on the server and stays final there, but a reloaded or shared map draws the similar-name line again, unanswered. Pressing a different answer then says the pair is final.
- *An announcement when a line is hidden.* After Not the same, the line disappears; the receipt that had focus goes with it.

**How we'll know if this was right.**
- `tests/unit/bill/rank.test.ts`: 12 records, at most 3 a family, families in rank order, Intel's note says 1 more.
- `tests/unit/share/replay-rank.test.ts`: a replayed copy with no ranked notice is ordered by rank.
- `tests/unit/components/map-fit.test.tsx`: a too-big ranked map opens at zoom 1 and Fit map never goes below it.
- `tests/unit/components/map.test.tsx`: no two boxes or lines share a name; the similar-name choice works from the keyboard, a confirm stays dashed, a reject hides the line.
- `tests/unit/api/tools.test.ts`: a display-only confirm writes the decision row and no same-as link.
- A live first answer for H.R. 4346 draws the five families above, with solid lines that open their filings and dashed lines between same-family records.

**What actually happened.**
