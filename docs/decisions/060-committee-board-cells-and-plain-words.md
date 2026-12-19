# 060. The committee board says what each cell is, in two wordings that carry the same facts and the same caveats

Date: December 18, 2026. Builds on decisions 053 (separate money channels), 056 (joint committees linked to no member), 057 (PAC lines by ids) and 059 (the PAC question). Code: `lib/money/board/`, `lib/openui/committee-board-schema.ts`.

**Decision.** The board's props (the data the board screen draws) are written by the server from records already read. Each cell is one of a fixed set of kinds: a figure (an amount with the rows behind it), "no records found", "could not check" with a reason, and for the PAC column "waiting for you to confirm the PAC" or "not shown, you said no". The "Everyone" setting gets the same props with plainer sentences; every warning the detailed version carries ("caveat", such as "partial" or "could not check") is worked out once from the built board and then written in the chosen wording, so the plain version cannot leave one out.

**Why this came up.** The board puts named senators next to dollar figures on a public screen. Three things could go wrong quietly: a source that did not answer shown as "$0" or "no records"; a plain-language version that drops the warning that a figure is partial or matched only by a name; and a PAC figure shown before a person has said the PAC is the company's.

**Options.**
- **A. Text written by the screen (Task 6) from bare numbers.** Smallest props. Every wording rule would then live in a React component, outside the banned-wording test, and the plain version would be a second set of components that can drift.
- **B. Sentences written by the server in the props, two wordings from one list of caveat keys (chosen).** The props are larger, and the screen must show the text it is given rather than write its own.
- **C. One wording only.** Simplest. The design asks for a plain-words version for the "Everyone" setting.

**What we chose and why.** B. Decided by Claude as controller; Tarik can veto. With every sentence in the props, one test can scan everything the board can say for banned phrases ("received money", "influence", "lobbied for", and the rest) in every state, and another can check that the plain version lists the same caveats as the detailed one. Further calls made here:
- A cell is "no records found" only when the source answered with nothing at all. When the only rows found have no filing link, the cell is a figure of $0 with the count of unlinked rows, because something was found.
- A read cut short with nothing kept is a "partial none", worded "none in the part that was read", never "no records found".
- Before a person answers the PAC question, or after they answer no, no PAC figure, memo line, unlinked row or cross-check appears anywhere in the props, even when the money was read with the PAC's id.
- If a person confirms a PAC other than the one the money was read with, the builder stops with an error rather than show the wrong PAC's figures.
- The FEC side of the PAC question carries no link: the evidence has no FEC page address, and the board does not build one.
- Rows are sorted by the last name congress-legislators gives (so "Cortez Masto" files under C), which meant adding `lastName` to the money answer.

**What we gave up.** The screen cannot rephrase anything; a wording change is a server change. The props for one board are about 10 KB on the four-seat recording; a 24-seat board will be several times that, which counts against the 1 MB share limit. A "no records found" employee cell can sit beside memo lines for the same member listed apart below it, since memo lines are a different kind of record (decision 053).

**How we'll know if this was right.** `tests/unit/money/board.test.ts` and `board-states.test.ts`: every could-not-check case stays could-not-check in both wordings, the banned-wording scan passes in every state, and the plain version carries every caveat. On the live board, a reader of the "Everyone" version should be able to say which figures are partial or unconfirmed without switching to the detailed version.

**What actually happened.**
