# 034. A bill's lobbying search asks lda.gov for the newest filings first, reads the bill-number searches before the title search, and says what a partial list covers

**Decision.** When the app reads every lobbying form that names a bill, it asks lda.gov (the Senate's lobbying disclosure site) to send the newest-posted forms first, searches the later year of the bill's Congress first, and finishes every search for the bill's number before it starts the search for the bill's title. When lda.gov is too busy to answer everything, the bill card, the coverage line under the first answer and the walkthrough now say which searches were read (in full, in part or not at all) and the first and last day the forms that were read were posted.

**Why this came up.** The owner asked "Who lobbied on H.R. 4346 of the 117th Congress?" (the CHIPS and Science Act) and the map drew eight boxes from 2021 filings about the Legislative Branch spending bill, which carried the same number before it became the CHIPS bill. lda.gov sends its results oldest first unless asked otherwise, and it was busy after the app had read 39 forms, so the part the app kept was the oldest part. What was at stake: a partial answer that looks like the whole answer to a different question, about one of the most lobbied laws of the decade.

**Options.**
1. *Ask for newest first and spend the requests on the bill-number searches first (chosen).* One extra setting per request (`ordering=-dt_posted`; lda.gov's own API lists posting date, rising or falling, as the only ordering it offers for filings) and a change in the order the searches are sent. Cost: within one posting day the order is not fixed, so a page boundary can shift by a row while the app reads; the app already keeps each form once by its id, and a form posted mid-read can push one row to the next page, which is then read twice and kept once. The title search, which is slow (41 pages for H.R. 4346) and adds little (6 forms for H.R. 4346, 93 for S. 1367), is the part left unread when lda.gov is busy.
2. *Keep lda.gov's order and read more pages before giving up.* Cost: lda.gov's limit is 120 requests a minute; reading more means waiting longer, and the part kept when it is busy is still the oldest.
3. *Read the oldest and the newest pages and skip the middle.* Cost: two partial windows are harder to explain honestly than one, and the request count is the same.

**What we chose and why.** Option 1. Claude chose it as the brief asked; Tarik has the final say. Measured on live lda.gov on 2026-12-17, by recording the real pages once (117 requests, no 429 answers) and replaying them with lda.gov "busy" after a fixed number of requests:
- H.R. 4346 (117th): reading every search in full gives 493 forms from 196 filers and 289 clients. With only 10 requests answered the app keeps 146 forms (118 of them from 2022, posted 2022-10-20 to 2024-05-24); with 40, it keeps 487. Both already include the 2022 CHIPS-era filers present in the records, for example the clients Intel Corporation, Texas Instruments Incorporated and Taiwan Semiconductor Manufacturing Company (TSMC) and the firms Prasam, Thorn Run Partners, Mehlman Consulting and K&L Gates (the 40-request read adds Applied Materials and Micron Technology).
- S. 1367 (119th): 254 forms in full; 134 with 10 requests answered (posted 2025-10-20 to 2026-10-20); all 254 with 40.
A list cut short is cached under a new key, so nothing read the old way is served again.

**What we gave up.**
- *A whole count stays rare for big bills.* The searches finish quickly now, but checking each filer-client-year group for a later amendment takes one more request per group: about 490 groups for H.R. 4346 and 257 for S. 1367. At 120 requests a minute that is longer than the card waits, so the card for a heavily lobbied bill will often still say its count is of what was read.
- *The posting window is a range, not a promise.* The two years are searched side by side, so a cut-short list can hold the newest forms of each year; "posted from X to Y" says the range of what was read, not that every form in that range was read.
- *Search speed for titles.* The title search runs last, so on a busy day the forms only it finds (a few for H.R. 4346, more for S. 1367) are the ones missing, and the notice says so.

**How we'll know if this was right.** Asking about H.R. 4346 of the 117th Congress draws filers and clients from 2022 forms, not 2021 Legislative Branch forms. When lda.gov is busy, the card notice names which searches were read and a posting window whose dates match the newest and oldest forms in the card's list. The unit tests in `tests/unit/agent/bill-search.test.ts` keep the order: number searches, later year first, then the title search.

**What actually happened.**
