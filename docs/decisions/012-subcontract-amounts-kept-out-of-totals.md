# 012: "On behalf of" subcontract amounts stay out of a company's totals by default

Date: December 14, 2026. From Phase 0 scenarios B1, B10 and B11.

**Decision.** When a lobbying filing's client reads "FIRM A ON BEHALF OF COMPANY B" (also written "OBO"), the app treats it as a subcontract: firm A was hired by another firm working for company B. Its amount is shown separately on company B's screen and left out of company B's totals unless the person adds it.

**Why this came up.** In B11, Radius Advocacy filed for "Capitol Dome Advocacy OBO ASCAP". Capitol Dome also filed for ASCAP directly. If the subcontract were added in, the same money may be counted twice, and the filings do not say whether it is. Seven of the 121 new AI registrations in B1 were written this way.

**Options.**
- **A. Leave them out by default, show them separately, let the person add them.** No double counting by default. A total can be lower than what the company really spent.
- **B. Add them in.** Totals can be higher than the real spend, and the screen cannot tell which.
- **C. Drop them from the screen.** Hides filed records, which breaks the promise to show what is filed.

**What we chose and why.** A, chosen by Tarik on Claude's recommendation. An undercount that is labelled is safer than an overcount nobody can see.

**What we gave up.** Totals for companies that use subcontractors are lower than their full spend until the person adds the subcontract line.

**How we'll know if this was right.** Every company total on screen says whether subcontracts are in or out. The parity tests include the Radius and Capitol Dome case.

**What actually happened.**

