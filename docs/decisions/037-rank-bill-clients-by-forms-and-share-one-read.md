# 037. A bill question draws the clients with the most forms naming the bill, ranked in code; the card and the agent share one read

**Decision.** Five changes, from Tarik's rulings of 2026-12-18:
- *Newest year first.* A bill search reads the later year of the bill's Congress whole (the bill's numbers, then its short title) before it sends any search of the earlier year. Within each year, the newest filings come first. The year a question names now picks the Congress. It no longer cuts the list down to that one year.
- *Ranked by number of forms.* Code decides who is drawn for a bill question, never the model. Clients are ranked by how many distinct forms (filings) name the bill. Ties go to the client with the newest form. Each client is kept as the form names it: lda.gov gives one company a separate client id for each lobbying firm it hires, and the app does not join those ids on a name (rule 3). The records map draws the top 12 as boxes. Each box has a line to the bill from its newest form. The agent's bill search hands the model the same ranked 12, with their counts, in place of "the 40 newest" filings. The server then drops any client box the model draws that is not in that set. The map's status line says it in both wordings. Plain: "The 12 organizations with the most forms naming this bill; N others not drawn". Official: "The 12 clients with the most filings naming this bill; N other clients not drawn".
- *One read, shared.* While a read of a list is running, its row in `sync_runs` says "running" (that column's existing default value, so no database change was needed). A second caller that asks for the same list waits for that read and uses its result, instead of reading lda.gov again. A marker older than five minutes counts as dead and is ignored. If the read it waited for failed, the second caller reads for itself.
- *A ceiling for very large bills.* A bill's read stops after 2,500 results (100 of lda.gov's 25-result pages), newest first, across all of its searches. Each search past that point reads only its newest page, which also tells the app how many results it has. The card counts what was read and says so: "This bill has about N results on lda.gov; the newest X were read."
- *Small card fixes.* The card's read window now comes from the rows it actually counts. When Congress.gov fails, the card names Congress.gov. When Try again comes back with no rows, the bars already on screen stay and the card says why.

**Why this came up.** The owner asked "Who lobbied on H.R. 4346 of the 117th Congress?" (the CHIPS and Science Act). Neither the model nor the map built from the records alone showed the CHIPS-era filers, although the stored list holds them:
- The model was told to search "filing_year 2021", and that filter cut the list down to the 2021 Legislative Branch filings.
- The records map drew the newest firm and client pairs, which turned out to be corrected filings from 2023 and 2024.
- A list cut short held the oldest year's filings, because 2021's searches were sent next to 2022's.
- The card and the agent read the same list from lda.gov at the same moment, and the model waited about two minutes for its own copy.

What was at stake: the best-known bill of that Congress was drawn from the wrong year's filings, or from whichever forms happened to be posted last. And someone waiting on a map got nothing for minutes.

**Options.**
1. *Rank by number of forms naming the bill (chosen).* Cost: this is a count of paperwork, not of money or importance. A client whose lobbying firm files every quarter outranks one that filed once with a large amount. Big companies are split across their firms' client ids, so Intel shows up as several separate clients with two forms each and does not reach the top 12. In the stored H.R. 4346 list, the top 12 include SK hynix's Solidigm (three forms, through Forbes-Tate) next to Xcel Energy, the Sixteen Thirty Fund and Ohio State.
2. *Rank by dollars reported.* Cost: most forms report one amount for all the issues on them, so the dollars cannot be split out to one bill. Ranking by them would suggest a share of spending that the records do not show.
3. *Keep "newest first".* Cost: the map shows whoever posted last, which for this bill means amended filings from 2023 and 2024.

For the shared read, the other option was to send the card's list along with the agent's request, the way tap context is sent. That helps only once the list is already finished, and in that case the cache already serves it. The problem was two reads running at the same moment, and only a marker the two processes can both see stops that.

**What we chose and why.** Tarik made the rulings: rank by forms, one read shared, the newest year first, and a ceiling. Claude chose the details: rank by client id, 12 boxes (the first answer's whole allowance of new boxes), the bill box with its own allowance, a 2,500-result ceiling, a five-minute marker, and dropping model boxes that are not in the ranked set rather than only asking the model not to draw them. Lines and amounts still go through the same record check, so a solid line is still one filed record and every amount comes from the filing.

**What we gave up.**
- *Whole companies.* Because client ids are never joined on a name, a company that hired several firms is split, and it can rank below a small client that files every quarter. A screen that offers likely matches, and lets the person decide whether to join them, would fix this. It is not built.
- *Firms on the map.* The records map now draws clients only. The firm that filed is on the form that each line opens.
- *The full count for very large bills.* Past 2,500 results, older forms are not read. The bars show only the newest part, and the card says so.
- *A busy lda.gov can still hold everything up.* A second caller can now wait up to five minutes for a read that is struggling, where before it would have made its own attempt.

**How we'll know if this was right.**
- "Who lobbied on H.R. 4346 of the 117th Congress?" draws 12 clients ranked by their forms naming the bill, and the status line says so. Each solid line opens a filing that names H.R. 4346.
- With a working model and the card's list already read, the first box appears in about 20 seconds or less.
- The tests: `tests/unit/bill/rank.test.ts` (the real stored list), `tests/unit/records/cache.test.ts` (the shared read), `tests/unit/agent/bill-search.test.ts` (newest year first, ranking, the ceiling), `tests/unit/api/bill-card.test.ts` (Try again).

**What actually happened.**
