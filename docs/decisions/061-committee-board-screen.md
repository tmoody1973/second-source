# 061. The committee board on screen: a table that only sorts on request, empty figures said in words, the PAC question folded once answered

**Decision.** The CommitteeBoard component (`components/evidence/CommitteeBoard.tsx` and `components/evidence/committee-board/`) draws the board props of decision 060 as one real table, one row per seat, three money columns that are never added. It shows only the sentences the server wrote, and makes these screen-side calls:

1. **Alphabetical by default; a sort is a view.** Each column heading is a button. Pressing one orders the rows by that column's own counted figure, highest first, with cells that have no counted figure after them; pressing it again, or pressing Member, goes back to the builder's alphabetical order. The figures never change, and a status line says what the order is ("Sorted by PAC. Press it again for the alphabetical order."). The builder's footer still says "not a ranking".
2. **No figure without a count, and no bare $0.** A cell where rows were found but none has a filing link shows the count of unlinked rows and no amount. A figure with nothing found at all (a shared joint committee whose reports carry no counted row, a receiving committee in the PAC cross-check that reported nothing) says "no records found".
3. **The unattributed block is closed.** "Gifts to joint committees FEC links to no member" is a `<details>` element whose closed line is the label and the count of committees, with no dollar figure; the note and each committee's own sum and filings are inside. The same note is left out of the board's notes list so it is said once.
4. **The PAC question.** Before anyone answers, the question, the two filings that name the PAC and the grade are shown open, and the PAC column's key says "waiting for confirmation" instead of the "as the PAC filed it" description, so the column does not read as a claim. Once answered, the question folds to one closed line with the answer; its evidence stays one press away. Yes and No buttons appear only when the page passes an `onPacAnswer` callback; a replayed or shared board has none.
5. **Fitting the side panel.** At 1440 wide the table fits the 480 px side panel with every column in view. On a phone the table scrolls sideways inside a focusable region (arrow keys scroll it), with a hint line; the member column stays in view and has a thin line at its edge so what scrolls under it reads as cut off.
6. **Addresses for the board's own filings.** The board wraps itself in a record provider that maps each `ref` in its props to its `url`, so every chip opens the exact filing without the page's record list holding them.
7. **Schema change for OpenUI Lang 1.3.0.** Every nullable prop in `lib/openui/committee-board-schema.ts` became `.nullable().default(null)`: the parser treats a `null` in a required key as an error unless the key has a default, and the renderer drew nothing.

**Why this came up.** The board is the screen a reporter reads to see which senators appear in a company's money records. Two things could go wrong on screen even with correct props: a table that opens sorted by dollars reads as a ranking of who got the most, and a "$0" or a blank reads as "nothing happened" when the truth is "found but not linked" or "not read".

**Options.**
- **A. Open sorted by the largest figure,** as the TargetBoard mockup (04) does. Fastest to scan. It reads as a ranking and invites adding the columns across.
- **B. Alphabetical, sort only on request, empty states in words** (chosen). One more press to see the largest figure; every state says what it is.
- **C. No sort at all.** Simplest. A reporter with 24 seats has no way to bring one column's figures together.

**What we chose and why.** B. Decided by Claude as controller; Tarik can veto. Where mockup 04 shows "$0" and a sorted table, the spec wins: the spec rules out a bare $0 and fixes alphabetical as the default order.

**What we gave up.** A sorted view still lines figures up from highest to lowest, which a screenshot can present as a ranking; only the status line and the footer say otherwise. On a phone only two of the four columns are in view at once. Some headings are the screen's own words, not the builder's ("Member", "Listed apart", "How this was counted", the sort status line and the phone hint), so a wording change there is a screen change. The answered PAC question hides its evidence behind one press.

**How we'll know if this was right.** `tests/unit/components/evidence/committee-board.test.tsx` (every cell kind in words, no bare $0, no total, banned-phrase scan, keyboard reach, axe) and `tests/e2e/committee-board.spec.ts` (sort changes order but not figures, every column fits at 1440, the phone table scrolls with the member column in view, no serious axe issue). In use: a reporter shown the board should be able to say, without help, which cells were not read and that the columns are not added.

**What actually happened.**
