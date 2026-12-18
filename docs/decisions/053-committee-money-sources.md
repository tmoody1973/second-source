# 053. A committee's members against one company's money records: three channels, kept apart, each tied by an identifier or shown as a name match

**Decision.** For a question like "which members of the Senate Banking Committee appear in money records tied to Anthropic", the app reads three kinds of record and returns them as three separate channels, never added together:

1. **Employee gifts.** FEC Schedule A rows (the itemized receipts a campaign committee files) on the member's own committees, from individuals whose filed employer matches the company. A member's committees come from FEC's own candidate ids: the campaign committee and any joint fundraising committee FEC files under the candidate id, plus leadership PACs (a PAC a member sponsors) that FEC files under the member as sponsor.
2. **The company's PAC.** The PAC's gifts as the receiving committee filed them (Schedule A rows that carry the PAC's FEC id).
3. **Lobbyist gifts.** LD-203 reports (the twice-yearly contribution reports every registered lobbyist files on lda.gov) by lobbyists whose lda.gov lobbyist id is on the company's LD-2 lobbying forms.

Each channel says either "checked" with a total that is the sum of the rows listed beside it, or "could not check" with no figure (rule 5). The code is `lib/money/committee-money.ts`; the sources are `lib/sources/fec.ts` and `lib/sources/lda.ts`; the live check is `scripts/verify-committee-money.mjs`.

**Why this came up.** Tarik wanted to tell a story circulating on X in Second Source: "9 of the 23 Senate Banking Committee members who spoke at the hearing received money from Anthropic: $1,100,940 from employees, $30,000 from Anthropic's PAC, and $74,800 from Anthropic's lobbyists." That sentence mixes three different records, says "received money from Anthropic" about gifts from people who only list Anthropic as their employer, and ties lobbyists' gifts to senators by name. Getting this wrong would put a motive-laden claim on screen with a number the records do not back.

**Options.**
- **A. One combined figure per senator,** as the X post does. Easy to read. It adds a company PAC's gift to an employee's personal gift and to a lobbyist's personal gift, which are different people's money, and it breaks rule 4.
- **B. Three channels, each with its own records, its own total and its own "could not check".** More to read, but every figure is a sum of filings a person can open.
- **C. Employee gifts only,** since FEC ties them to a committee by id. Simplest and most solid, but it drops two of the three things the story is about.

**What we chose and why.** B, as the task brief set out (Tarik's request, Claude's build). What ties each channel to a member:
- FEC rows are tied to a member by **committee id**, a shared identifier (rule 3). OpenFEC matches the employer by words, not by the exact string ("ANTHROPIC" also returns "ANTHROPIC PBC" and "ANTHROPIC, PBC"), so every row keeps its employer exactly as filed and the result lists every spelling it met, with a count. The claim is only "this person lists X as employer".
- A gift that passes through ActBlue or WinRed (a conduit) appears on the conduit's report and again on the candidate's. Only rows on the member's own committees are kept, so it is counted once.
- **Memo lines** (memo code X) are kept apart. On a candidate's report they mostly itemize the share of a joint fundraising committee's transfer (a committee several campaigns raise money through together) back to each giver. They get their own sum, beside the channel's total and never added to it, because when the joint committee is itself one of the member's committees the gift to it is already counted.
- An LD-203 line is tied to a **lobbyist** by lobbyist id, a shared identifier. But it names its recipient only as text (the payee committee's name, the honoree's name), so tying it to a **senator** is always a name match across two sources. It is labelled `name_on_form` when the payee equals one of the member's FEC committee names (upper case, punctuation as spaces, nothing else), or the honoree equals the member's name as the members list writes it (after a fixed list of leading titles such as "U.S. Senator" and "The Honorable", and a trailing party-state tag such as "(R-IN)"). It is `near` when only the last name is there. The map will draw both dashed; `near` lines are listed apart with no total.
- Each lobbyist line says whether its date falls on or after the first quarter the company's forms name that lobbyist. Nothing is dropped for it; the person can see both.
- The committee's members are the roster snapshot's seats, with its date. The result says plainly that this is not a record of who spoke at a hearing.

**What we gave up.**
- **A single headline number.** The X post's "$1,205,740 to 9 senators" cannot be produced, by design.
- **Joint fundraising committees FEC does not link to the candidate.** The live check found Pete Ricketts Victory Fund (C00832949), a joint committee named for the senator, with no candidate id on its FEC record, so it is not read as one of his committees. His campaign's memo lines show his share of its transfers ($52,500 from people listing Anthropic), but not the gifts to the fund itself. The only id-based link is the transfer line on his campaign's own report; reading those is not built yet.
- **Small gifts seen only at a conduit.** A gift under $200 a year is not itemized on the candidate's report; ActBlue and WinRed itemize it on theirs. Those rows are left out, so a $20 or $320 figure in the draft is not reproduced.
- **The PAC's gifts not yet on the recipients' reports.** Reading the PAC channel from the recipients' side (the brief's choice) found $17,500 to the committee's members. The PAC's own disbursement report (Schedule B, page 1 of 2) lists $28,500 to them, including Warnock, Reed, Ricketts, Blunt Rochester and Cramer, whose reports did not carry the PAC's id. Reading the PAC's own report would be more complete; it is a one-function change if Tarik wants it.
- **Noise in `near`.** A common last name (Smith, Scott, Kennedy) pulls in other people: 24 near lines for Tina Smith.
- **Lobbying firms' own LD-203s.** Only individual lobbyists' reports are read, not the reports a firm files for its PAC.

**How we'll know if this was right.** Run `node --env-file=<.env.local> scripts/verify-committee-money.mjs --rows`. On 2026-12-18 it used 22 FEC calls and 101 lda.gov calls in 19 seconds, every channel answered, and each figure traces to rows with a filing link. The check is right if, for a sample of ten rows per channel, opening the FEC image or the lda.gov form shows the same name, amount, date and recipient. The draft agreed exactly for Van Hollen, McCormick, Hagerty, Kim and Cortez Masto, and its lobbyist total ($74,800) is within $1,200 of ours under the "first named quarter" rule ($76,000). If a reporter finds a gift on a member's report that the check missed, find which committee it sat on and whether FEC links that committee to the member.

**What actually happened.**
