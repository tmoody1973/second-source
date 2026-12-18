# 032. When lda.gov is too busy to finish a bill, the app keeps what it read and says plainly that it is not all

**Decision.** When lda.gov stops answering partway through a bill's search, the app keeps every page it already read. The bill's bars count those forms, and a notice under them says how much was not read: "lda.gov was busy partway through one search: the app read 50 of its 69 results; ... The counts are of what was read; the full count is not known. Open this panel again to read the rest." The working list, the status line, the first answer's coverage line and the walkthroughs say the same. If the first page fails, nothing was read, and the screen still says "could not check". A 429 from lda.gov (its "too many requests, wait N seconds" reply) now pauses every lda.gov request in the process for up to 60 seconds, and the screen says "lda.gov asked us to wait N s". Each filing's Act name next to the bill number is now checked against every title the bill has carried, not only its display title.

**Why this came up.** On 2026-12-17 a real person asked "Who lobbied on H.R. 4346 of the 117th Congress?", the CHIPS and Science Act. The map came back empty and the panel said lda.gov "was busy and did not answer". lda.gov does hold the forms: 508 search results in 2022 name "H.R. 4346". There were two causes.
- *One failed page threw away all the others.* A big bill takes 25 or more pages, and several searches run at once. lda.gov answered 429 with a 38 to 46 second wait, the app gave up after 30 seconds, and one failed page discarded every page already read.
- *The Act name was checked against one title.* Congress.gov lists 9 different titles for H.R. 4346, among them "CHIPS Act of 2022", "Supreme Court Security Funding Act of 2022" and "Legislative Branch Appropriations Act, 2022". In 25 real 2022 forms that name H.R. 4346, 8 were held back as near matches because they used one of the other titles.

What was at stake: a person who asks about the best-known bill of that Congress was told, in effect, that the record could not be read, when most of it could.

**Options.**
1. *Keep what was read, chart it, and say what was not (chosen).* Cost: a chart that is not the whole record. The notice has to carry that, every time, in both wordings. It also reverses decision 027's "never chart a partial list" for this one case: a list lda.gov was too busy to finish. A list cut at the app's own page cap is still not charted.
2. *Keep what was read, but show no bars until every page is read.* Closest to decision 027. Cost: the CHIPS question still shows no bars, and the person still cannot see the hundreds of forms the app already holds.
3. *Retry until lda.gov answers every page.* Cost: lda.gov's waits are 40 seconds or more, a big bill can take many minutes, and nothing would show in the meantime. A bound is still needed, so this only moves the problem.

**What we chose and why.** Option 1. The brief for this fix asked for it, and Claude built it; Tarik has the final say. A partial chart with a plain notice is more useful than no chart, as long as nothing on screen reads as the whole count. Rule 5 (no result is a result) still holds: an empty partial list never says "no records found", and a first page that fails is "could not check". A partial list is never cached, so "Open this panel again" really reads again.

Three supporting choices, measured on live lda.gov data on 2026-12-17:
- *Wait up to 60 seconds for a 429.* The waits seen were 38 to 46 seconds. Longer than 60 holds a first answer too long, and a count that finishes late still fills the cache.
- *Look amendments up once per firm, client and year,* not once per quarter. For H.R. 4346 that is 325 lookups in place of 490; for S. 1367, 105 in place of 257.
- *Keep the search on the bill's short title whole.* For H.R. 4346 it took 41 pages and found only 6 forms the number searches missed. For S. 1367 it took 22 pages and found 93. Narrowing it to "title AND number" kept 20 of those 93 and lost the case where a form writes "H.R. 2794/S. 1367" as one word. The yield cannot be predicted from the bill, so the search stays whole.

**What we gave up.**
- *A chart that is always the whole record.* The bars can now be a part of it. The notice says so, but a quick reader could still miss it.
- *Speed on a big bill.* Honouring a 46-second wait means a count can take minutes. The card shows the facts first and says "counting" meanwhile.
- *Catching misspelled titles.* "CHIPS and Sciences Act" and "NASA Authorization Act" (for the "National Aeronautics and Space Administration Authorization Act of 2022") still read as near matches. A near match is dashed and left for the person to decide, which is the safe side of rule 3.
- *Two processes, two gates.* The agent runs in its own process, with its own lda.gov gate. Its waits are not shown in the status line, and it can read the same bill at the same time as the card's count.

**How we'll know if this was right.** The CHIPS question shows bars and a notice that names how much was read, never "could not check". No one reports a bar chart they took for the full count. The near matches on H.R. 4346 drop from about 1 in 5 of the forms that name the number to under 1 in 25. "Open this panel again" on a partial card gives a fuller count.

**What actually happened.**
