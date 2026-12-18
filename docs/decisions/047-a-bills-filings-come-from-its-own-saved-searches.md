# 047. A bill's filings come from its own saved searches, not a scan of every filing

**Decision.** When the app gathers the lobbying filings for a bill (the bill card and a tap on a bill box), it reads the list of filings that the bill's own searches saved, and fetches those filings by their record number. It no longer searches the text of every cached filing for the bill's number.

**Why this came up.** The quality review of 2026-12-18 (item 5). Every bill tap read every cached lobbying filing as text and looked for the bill's number in it. That cost grows with the whole cache, not with the bill, and a short number such as "S. 5" matches a large share of filings by accident (in record numbers and dollar amounts). As the cache grows, every bill tap gets slower.

**Options.**
1. *Read the bill's own saved searches (chosen).* Each bill search already writes a small row naming the filings it found (the `sync_runs` table, the app's record of each search it ran). Cost: no database change; a filing that only a client's or a firm's search found is no longer counted for the bill until a search for the bill itself finds it.
2. *A new table linking each bill to its filings.* Cost: a database migration (a change to the database's structure), which this round of fixes may not make.
3. *A text index (a lookup structure that finds words inside text quickly) over the filings.* Cost: also a migration, and it would still match "S. 5" inside unrelated numbers.

**What we chose and why.** Claude chose option 1: it needs no migration and reads only the bill's own rows. Tarik has the final say.

**What we gave up.** Completeness for filings found by other routes: a filing that names the bill but was only ever fetched for a client or a firm is not counted for the bill. The bill card's own search finds them the first time the bill is opened, so in practice the gap closes on first use. The bill search rows themselves are read without an index; that is fine while there are few of them.

**How we'll know if this was right.**
- `tests/unit/map/tap-context.test.ts` and `tests/unit/bill/load.test.ts`: a bill's filings come from its saved searches.
- Bill taps stay fast as the cache grows; if the search rows themselves become slow, option 2 is the upgrade.

**What actually happened.**
