# 042. A figure's citation is written by code, in the forms' own terms, with every filing's link

**Decision.** Each stat tile and each bar in the panel has a Copy citation button. The text is built by `lib/panel/citation.ts`, never by the model, from the figure exactly as the panel shows it:

- the exact figure, never the short one: "$711,600", not "$712K";
- what it is, from the figure's own label, and what it covers, from its sub-line, which carries the whole-filing, all-issues qualifier and any "counted once" note (lib/panel/statements.ts);
- a dollar figure always says "whole filing, all issues", even when its sub-line does not, because a lobbying form reports one amount for the whole form, whichever issues it lists;
- how many records it is counted from: "across 29 filings" or "from 1 filing";
- the source by name (Senate LDA, FEC, Congress.gov, Senate.gov) and the day it was read: "accessed Dec 17, 2026". On a shared link that is the day the link was saved; live, it is the day the citation is copied, in Washington time;
- then one link per filing, each on its own line: the lda.gov page for that filing. A record with no page the app can name is listed by its id, never by a made-up link.

Example: "$711,600, reported income and expenses (29 reports, whole filing, all issues; an amendment replaces the report it corrects; 4 filings report the same amount for the same client and quarter; counted once), across 29 filings, Senate LDA, accessed Dec 17, 2026." followed by the 29 filing links.

When the browser will not copy, the citation is shown in a box to select by hand, with a line saying so. "Copied" is said aloud to a screen reader.

**Why this came up.** Task 30b, item 7. A reporter who quotes a figure needs to say what it counts and where it came from. At stake: a citation that drops "whole filing, all issues" turns one form's total into a claim about one bill. A figure written as "$712K" does not match the filing. A model-written sentence could add a word that implies motive (rule 4).

**Options.**
1. *Code writes the citation from the panel's own figure statements (chosen).* Cost: the wording is fixed and a little long; a reporter may trim it.
2. *The model writes a citation as part of the panel.* Cost: wording varies between answers, can drop the qualifier, and needs a check of its own.
3. *Copy only the filing links.* Cost: the figure and what it covers are lost, which is the part most likely to be quoted wrong.

**What we chose and why.** Claude chose option 1, as the brief asked ("computed by code ... carries the whole-filing/all-issues qualifier and any counted once note. Records and dates only"). The label and sub-line come from the same server code that writes the figure, so the citation cannot say something the tile does not. Tarik has the final say on the wording.

**What we gave up.**
- *Short citations.* A figure from many filings copies as a long block of links. That is the record; a reporter can cut it.
- *A house style.* The format is the app's own, not AP or Chicago.
- *The day as a time.* "Accessed" names the day only, as the forms do.

**How we'll know if this was right.**
- `tests/unit/panel/citation.test.ts`: the exact figure, the label, the sub-line, the qualifier added when missing, "across N filings" or "from 1 filing", the source, the day and one link per filing; a record with no page is listed by its id.
- `tests/unit/components/evidence/figure.test.tsx`: the button copies that text, says Copied, and shows the text when the browser refuses.
- A pasted citation, checked against its filings, matches each figure and link.

**What actually happened.**
