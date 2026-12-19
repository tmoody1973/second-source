# 036. When the model cannot answer, wait for the bill's count; keep a list lda.gov was too busy to finish for five minutes; never charge for an answer that never came

**Decision.** Three changes, decided by Tarik on 2026-12-17 (options (a) and (b) from the Job C report, not (c)):
- *Wait for the count.* When AI Gateway refuses a first answer, or the model fails, before it drew anything, the server keeps waiting for the bill's count past the card's usual 60 seconds, up to 270 seconds from the question (the route itself stops at 300). While it waits, the status line says why and what for: "Live answers are paused: the map will be drawn from the filings once they are counted · lda.gov asked us to wait 46 s". When the count lands, the map is drawn from the records (decision 035). If time runs out first, the card says the forms are still being counted, and nothing is drawn.
- *Keep a busy list for five minutes.* A bill's list of filings that lda.gov was too busy to finish is now kept in the record cache for five minutes. It is still marked partial everywhere. The card adds how old it is: "Read 4 minutes ago and kept for five minutes while lda.gov is busy; Try again reads it again." The card's Try again button never uses the kept copy, and a complete read replaces it.
- *No charge without an answer.* A model call that AI Gateway refuses (401, 402 or 403), or that fails before its first word, no longer counts as one of the person's daily answers and no longer takes its cost estimate (25 cents for a first answer). The charge is given back on the same rows and the same day. If the gateway reports that the failed call did cost something, that real cost is still added. A call that fails after its first word is charged as before.

**Why this came up.** The owner asked "Who lobbied on H.R. 4346 of the 117th Congress?" (the CHIPS and Science Act) while live answers were paused. The bill card counted forms, but the map stayed empty. Reading every form that names H.R. 4346 takes about 120 search pages plus hundreds of lookups for corrected filings. lda.gov's rate limit (it answers "too many requests, wait N seconds", HTTP 429) stopped the count, and it did not finish inside the 60-second wait. A list that lda.gov cut short was never cached, so every new ask started over and ran late again. Separately, five paused runs had put 125 cents and five answers on the day's spending rows, although no model ever answered. What was at stake: the best-known bill of that Congress showed an empty map, which looks like "no records", and people were charged for answers they never got.

**Options.**
1. *(a) Wait longer for the count, only when the model failed (chosen).* Cost: the person may wait up to about four and a half minutes, and the "live answers are paused" notice comes at the end of that wait. If it came first, the screen would treat the answer as over and stop showing progress.
2. *(b) Cache a list lda.gov cut short, for a short time (chosen, alongside (a)).* Cost: for five minutes, someone who asks again sees the same partial list, not a new read. The card says how old it is and offers Try again. This also stops two processes (the card and the agent) reading the same bill at once, since both read the same cache.
3. *(c) Leave it: the records map appears only for bills whose count finishes within 60 seconds.* Cost: the CHIPS question keeps showing an empty map.

For the time a busy list is kept: one minute would not outlast lda.gov's own waits (38 to 46 seconds seen) plus a read of about a minute. Thirty minutes would show a stale partial list long after lda.gov recovered. Five minutes covers "asked again right away" and "pressed the button twice". lda.gov posts new filings a few times a day, so a five-minute-old list is not out of date.

**What we chose and why.** Tarik chose (a) and (b), and asked for the charging fix; Claude built them and chose the details (270 seconds, five minutes, refund on the same day's rows). Nothing about what a line means changes: the map drawn after the wait goes through the same record check as decision 035, so a solid line is still one filed record, and amounts still come only from the filing. A kept list is never shown as complete, and an empty kept list never says "no records found".

**What we gave up.**
- *A long wait.* On a busy day, a paused answer can take up to about four and a half minutes to show its map, and the paused notice waits with it. The status line says what it is waiting for, so it does not look frozen. It is still slow.
- *Freshness for five minutes.* Asking again within five minutes shows the kept list, not a new read, unless the person presses Try again.
- *The estimate as a floor.* A call that failed before its first word used to cost at least 25 cents against the caps. Now it costs what the gateway reports, which can be nothing. A script that makes the gateway fail on purpose would not use up its caps. The reply cap still applies to every answer that starts.

**How we'll know if this was right.**
- With an invalid gateway key, "Who lobbied on H.R. 4346 of the 117th Congress?" shows a map drawn from the records, even when the count takes longer than 60 seconds.
- Asking again within five minutes shows "Read N minutes ago", and pressing Try again removes that label.
- The day's spending rows grow only for answers that started. Tests: `tests/unit/api/ask-bill.test.ts` (the wait), `tests/unit/records/cache.test.ts` (keeping), `tests/unit/api/ask.test.ts`, `tests/unit/api/tap.test.ts` and `tests/unit/limits/spend.test.ts` (the refund).

**What actually happened.**
