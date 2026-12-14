# 011: Rankings use only the PAC joins a person has confirmed

Date: December 14, 2026. From Phase 0 scenarios B2 and B9.

**Decision.** A screen that ranks people by money, such as "which Judiciary members took the least from these companies", counts only the company-to-PAC joins the person has confirmed. Unconfirmed joins are listed beside the ranking under "needs you", with each candidate PAC and the reason it is a candidate.

**Why this came up.** A PAC is a political action committee, the fund a company uses to give to campaigns. No public source links a lobbying client to its PAC by a shared ID, so every join is a guess from the name. In B9, among 58 client names, 15 joins were ambiguous, 22 were single matches nobody had confirmed, and 19 found nothing. At least 4 of the single matches were the wrong organization, and a search for "ASCAP" returned the Ambulatory Surgery Center Association's PAC. A ranking built on those guesses would state false totals about named members of Congress.

**Options.**
- **A. Confirmed joins only; unconfirmed ones listed as "needs you".** Every total on screen is true. The ranking screen starts with a confirm step, so it is slower to reach.
- **B. Show the ranking at once, with unconfirmed joins marked tentative.** Faster. A screenshot of the ranking loses the marks, and a member could appear to have taken money from the wrong company.
- **C. No ranking screens at all.** Safest, and it drops a question advocacy groups and students actually ask.

**What we chose and why.** A, chosen by Tarik on Claude's recommendation. It is rule 3 ("names never merge on a name match alone") applied to money.

**What we gave up.** Speed and some demo flash: the ranking appears only after taps. A thorough user confirms many PACs one by one.

**How we'll know if this was right.** No ranking total ever includes a PAC the person did not confirm (a test checks this). In use, people confirm or reject joins rather than abandoning the screen.

**What actually happened.**

