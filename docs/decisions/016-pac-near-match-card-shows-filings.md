# 016: The "same organization?" card shows the filings behind a PAC match, and a person still confirms

Date: December 14, 2026. From the PAC follow-up (`scripts/phase0/out/results-pac.md`). Keeps rule 3 and R14 as written; works with decision 011.

**Decision.** When the app suggests a company's PAC, the near-match card shows the evidence and its strength: "two filings agree" (the company's own LD-203 lists the PAC, and the PAC's FEC registration names the company), "one filing", or "name search only". The person taps yes or no for every match, whatever the strength.

**Why this came up.** No source links a lobbying client to its PAC by a shared ID. Two kinds of filing name the link by name: the PAC's FEC registration (its connected organization) and an in-house filer's LD-203 `pacs` list. On the 58 B9 names plus ASCAP, both filings agreed for 18, one filing supported 11, and 29 had name search only. The two never contradicted each other, and a filed field rejected every known wrong match.

**Options.**
- **A. Show the filings on the card; a person confirms every match.** Rule 3 holds exactly. Costs about 18 extra taps on a B9-sized set the records already settle.
- **B. When two filings agree, draw the link solid with no tap.** Fewer taps. Rule 3's "shared identifier" wording would have to change, and the link rests on name comparisons the app makes.
- **C. Like B, only when the company's own lobbying record supplied the PAC name** (16 of 58). A third tier to explain on screen.

**What we chose and why.** A, chosen by Tarik on Claude's recommendation. The never-break rules stay unchanged, and the card shows the app refusing to guess, with the filings to back the suggestion.

**What we gave up.** Speed for thorough users: a ranking over many companies needs many taps first.

**How we'll know if this was right.** Every PAC link on screen traces to a person's confirmation. People confirm strong suggestions in one tap rather than abandoning the screen.

**What actually happened.**

