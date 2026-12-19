# 066. Any company on the committee board: find the spellings FEC files it under, let the person tick them, then build

**Decision.** A person can ask the committee board about any company, not only the one set up in `lib/money/companies.ts`. For a company that is not set up, the app first finds the employer spellings FEC files employees' gifts under (for example "ANTHROPIC", "ANTHROPIC PBC" and "ANTHROPIC, PBC") and shows them in a picker. No board is built until the person ticks the spellings that count and presses Build. The board then counts gifts filed under exactly those spellings, with no model call and no PAC column.

The parts:

- `lib/money/resolver.ts` `findEmployerSpellings` reads FEC's employer summary (`/schedules/schedule_a/by_employer/`, a table FEC keeps of how many itemized gifts each committee received from people who wrote a given employer). It is used **only to discover spellings**. Its dollar totals are dropped the moment the page is read (`lib/sources/fec-employers.ts`), and the count shown beside each spelling is labelled as FEC's own.
- `lib/ask/committee-scope.ts` returns either `confirmed` (a company set up, by its slug) or `needs_resolving` (any other company, as typed). An unknown committee still gets the plain "not set up for that committee" line; a company phrase with no letters or digits, a control character or more than 80 characters gets a plain "could not read a company name" line.
- `lib/ask/committee-board-run.ts` and `lib/ask/committee-resolve.ts` run the two steps. A new stream event, `committee_employers` (a message from the server listing the spellings, each with FEC's count and whether it starts ticked), carries the list; the same event, with `confirmed` set, follows a board built from a pick.
- `components/controls/EmployerPicker.tsx` is the picker.

**Why this came up.** The committee board answered one company. A reporter will ask about the next one. FEC has no company identifier for employees' gifts: each donor writes their own employer, so one company is filed under many spellings, and some spellings that look the same are a different employer. Getting this wrong either misses gifts (too few spellings) or counts another employer's staff (a look-alike spelling counted on a name match, which rule 3 forbids).

**Options.**
- **A. Search FEC's itemized gifts by the typed name and count everything that comes back.** No extra step. FEC's employer search matches by word prefix ("ANTHROPIC" also returns "ANTHROPIC PBC" and any employer starting with that word), so this counts look-alikes on a name match.
- **B. Discover spellings from FEC's employer summary, tick only the typed name and its family by default, and let the person decide the rest.** Costs one extra screen and one extra read. Every spelling counted is one a person chose.
- **C. Keep a hand-built list per company.** Accurate for the companies on it, and no use for the next question.

**What we chose and why.** B. Decided by Claude as controller; Tarik can veto. The specific calls:

1. **The summary is for discovery only.** Its figures are FEC's aggregates, not filings a link can open, so they never reach a board. The board reads the itemized gifts for the ticked spellings, as before, and each figure is the sum of the rows listed beside it. The picker says the counts are FEC's own across every committee.
2. **The default ticking rule.** A spelling starts ticked when it is the typed name as written, or the same name once Inc, Corp, Corporation, LLC, Co, Company, Ltd and a leading "The" are set aside. That is the existing rule for lobbying clients (`isCompany` in `lib/sources/lda.ts`, decision 038), reused so the app has one rule. Everything else starts unticked, so "ANTHROPIC PBC" starts unticked for "Anthropic". Adding PBC to that list is Tarik's call, because the rule is shared with bill ranking.
3. **Only the ticked spellings count, exactly as filed.** A gift row counts only when its filed employer equals a ticked spelling (case and runs of spaces aside). This also applies to the company set up: FEC returns look-alike rows for a word-prefix search, and before this change they were counted. On the recordings, one TEAM CRAMER figure drops from $50,000 over six rows to $40,000 over five, because the sixth row is filed under "ANTHROPIC PBC" and the test asks "ANTHROPIC" only.
4. **Up to three summary pages are read** (300 rows). FEC is asked for its rows sorted by gift count, most first, so a cut-short read keeps the spellings with the most gifts; the picker then lists them in alphabetical order, never ranked. When there are more, the picker says only the first rows were read and other spellings may exist.
5. **Cache key by ticked set.** A board's cache key is the committee, a slug and the day. For a resolved company the slug is `set-` followed by a hash (a short fingerprint computed from the text: the same text always gives the same fingerprint, and different text in practice never does) of the lowercased name and the sorted ticked spellings, so the same set in any order is the same board, and a different set is a different board. The spellings list itself is kept for the day per name, in the same table, under a committee code no committee has (no migration). "Could not check" is never kept.
6. **Budget.** Every press (the resolver step, the build, a later press on the committee box) counts one reply on the guest's daily allowance. A resolver step that has to call FEC takes one of the hour's live boards (decision 064) and leaves a token (a one-use marker saved for that investigation, saying its read already took a slot) for that investigation; the first board built from it on the same day uses the token instead of a second slot, so a read plus a build is one live build. A resolver step served from the day's kept list calls nothing and takes no slot. When the hour's boards are used up, the resolver step reads nothing and says so in one line; when a saved example exists, it is shown with the line saying it answers a different question.
7. **Trust rule.** The browser sends the ticked spellings, so the server checks them before anything is read: at least one, at most 25, none blank, none longer than 100 characters, no control characters, and every one on the list this investigation's own saved log holds from the server. A spelling not on that list, or an oversized set, gets one plain line and no read. Someone who hand-builds a request can only change their own board, and only to a set FEC listed.
8. **No PAC for a resolved company.** The board does not look for a PAC, so the PAC column says "No PAC set up for this company" in every row, there is no PAC question, and a caveat says that an empty column does not mean there is none.
9. **Lobbying client names** use the typed name, as written or by the same family rule. Other clients lda.gov returns for the search are listed apart as near matches and never counted. The picker says this rule in a sentence.
10. **No total across channels**, as decision 053 already rules.

**What a person sees when discovery finds nothing or fails.**
- **Nothing found:** "No employer spellings were found for {company}: FEC's summary of {period} gifts lists no employer that starts with those words, so there is no board to build." No checkbox, no Build button.
- **FEC did not answer:** "Could not check: FEC did not answer, so the spellings {company} is filed under are not known yet." with a Try again button, which asks again (a new press). It never says "none".
- **Everything unticked:** Build is disabled and the line "Tick at least one spelling to build the board." is tied to the button.

**What we gave up.**
- **One extra step** before a board for any company not set up.
- **Lobbying forms filed under another spelling.** A typed "Anthropic" does not count forms filed for the client "ANTHROPIC, PBC", because PBC is not in the family rule; that client appears as a near match only. The fuller fix is a second picker that lists the client names lda.gov returns for the person to tick, like the employer spellings. Built later as the board's client question (decision 067).
- **The PAC column** for any company not set up.
- **Spellings past the first three summary pages**, said on screen when it happens.
- **Spellings that do not hold the typed words.** FEC's summary matches each typed word as the start of a word, so "Anthropic" never finds "PHILANTHROPIC FOUNDATION" (good), and never finds a misspelling such as one with a letter dropped (a miss).

**How we'll know if this was right.** Ask about a company not set up, live, and compare the picker's list with FEC's own employer summary page for that name and cycle: every spelling FEC lists on the pages read should be in the picker, with the same count. Then tick a set, build, and for ten rows open the filing: each should show one of the ticked spellings as the employer. If a reporter finds a gift under a ticked spelling on a member's committee that the board missed, check whether FEC files that committee under the member (decision 055) before blaming the spelling filter.

**What actually happened.**
