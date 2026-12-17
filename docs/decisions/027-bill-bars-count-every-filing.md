# 027. The bill card's lobbying bars count every filing that names the bill, or show none

**Decision.** The bars on a bill's card count every lobbying filing on record that names the bill in its Congress. When the app cannot read that whole set, it draws no bars and says why. It never charts a cut or partial list.

**Why this came up.** On S. 1367 (the NO FAKES Act) the bars showed 1 form in Q2 2026 and 39 in Q3 2026. The panel is sent only the 40 newest filings, and the bars counted those 40, so the newest quarter looked like a sudden spike. The card's small print said "40 most recent of 280", but a bar chart is read as the shape of the activity, and that shape was made by the cut, not by the record. Looking further, the agent's own bill search read at most two pages (50 filings) per spelling and year, and did not mark the list as partial, so even "280 on record" was a count of what happened to be cached.

**Options.**
1. *Keep counting the panel's 40 and word the caveat more strongly.* No new reads. But the picture stays wrong, and a caveat under a wrong picture does not fix it.
2. *Count every filing that names the bill, read through the shared cache, and draw nothing when the whole set cannot be read.* The bill search reads every page, up to 20 per spelling and year (500 filings each). A list that hits that limit is marked partial. Costs: more lda.gov requests, and a slower first answer for a heavily lobbied bill.
3. *Count from the record cache, whatever it holds.* No new reads, but the cache holds whatever earlier searches happened to fetch. That is the same problem as option 1, harder to see.

**A finding while building it.** lda.gov's search works by words, and it reads "H.R. 2794/S. 1367" as one word, so no search for "S. 1367" finds that filing. Searching the three spellings found 181 filings for S. 1367; adding the bill's short title from its Congress.gov record ("NO FAKES Act") found 271. So the bill search now sends the short title too, and the card lists every phrase it searched for. That way it says how the filings were found instead of claiming a completeness nobody can check.

**What we chose and why.** Option 2. Claude chose it, as the brief required ("never chart a truncated set"). The agent's bill search and the card share one read (`billFilings` in `lib/agent/tools.ts`), cached for a day under a new key, so old two-page lists are never reused. The card reads it alongside the Congress.gov record, and each read has its own 8-second wait. A count still running when the wait ends shows "still being counted", and the read carries on into the cache for the next open. If lda.gov asks the app to wait, the card says how long. `searchFilings` now marks any list it cut at its page limit, for every caller.

**What we gave up.**
- *Speed on big bills.* A bill named in thousands of filings now takes up to 160 lda.gov requests to search (8 phrases, 20 pages each). The pages after the first are read at once. S. 1367 takes about 23 seconds the first time, so its first panel opens with "still being counted" unless the first answer's search already filled the cache. Before, the search sent 12 requests and quietly read only part of the list.
- *Bars on the biggest bills.* Above 500 filings in one spelling and year, the card shows no bars and says there are more than one search reads.
- *Filings the search still cannot find.* For S. 1367, about 8 filings found earlier by searching "NO FAKES" alone or by the House companion's number are not in the 271. Searching the short title without "Act" would also match unrelated text for a title like "TRAIN Act", so it is not searched.
- *An amendment that drops the bill.* If an amendment removes the bill from a report, the bill search cannot find the amendment, so the original report is still counted. This matches how the panel and the map already treat amendments.

**How we'll know if this was right.** For S. 1367 and S. 2455, count the filings on lda.gov by hand for each quarter of the 119th Congress, across the three spellings, with amendments replacing the reports they correct. Every bar should match. No card should ever show bars with a "most recent of" line again.

**What actually happened.**
