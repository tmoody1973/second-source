# 038. A bill's client records are ranked by forms naming the bill and a title, grouped into name families, and the server completes the map with each record's firm

**Decision.** Five changes, from Tarik's rulings of 2026-12-18:
- *The rank key.* For each form (filing) that names the bill, the app also checks whether the same activity's text names the bill by one of its titles. The titles are the full Congress.gov set the match code already loads: popular, short and official. For H.R. 4346 that includes "CHIPS and Science Act" and "CHIPS Act of 2022". Each client record gets two counts. `named` is the forms that name the bill by number and by a title in one activity. `forms` is every form that names it by number. Records are ranked by `named`, then `forms`, then the newest form. The test is a whole-word phrase match, with no fuzzy matching. A trailing year and a full stop are dropped from each title first, so "CHIPS Act of 2022" also matches "CHIPS Act". The status line says exactly what was counted. Official: "The 9 client records, ranked by the filings that name H.R. 4346 and one of its titles, such as the CHIPS and Science Act, in the same activity, then by all filings naming H.R. 4346; N other client records not drawn". Plain: the same sentence, with "organizations", "forms" and "every form".
- *Name families.* lda.gov keeps a separate client record for each firm a company hires, so Intel's forms are split across four client ids. Records whose names are identical after one fixed normalization are grouped into a *name family*. The normalization (`familyKey` in `lib/bill/rank.ts`):
  - lower case;
  - "&" read as "and";
  - every run of punctuation becomes one space;
  - a leading "The" is dropped, and so is a trailing ", The";
  - then a trailing Inc, Corp, Corporation, LLC, Co, Company or Ltd is dropped, as many times as one repeats ("Co., Ltd.").

  Nothing else is changed: no edit distance, no abbreviations, and no other ending ("Incorporated" and "Holdings" stay). A family is used only to rank and to choose which records are drawn. Its counts are distinct forms across its records. Each record is still its own box with its own forms and lines. Records of one family that are both on the map are joined by a dashed `same_as` line labelled "similar name, not confirmed to be one organization". The app writes that line itself and never makes it solid. Any `same_as` line the model writes is still dropped.
- *The server completes the set.* After the model's reply, the server adds any ranked record the model left out. It uses the same statements and the same record check as the model's lines. It still drops any client box outside the ranked set.
- *The cap.* The map holds about 14 boxes (`MAP_BOX_CAP`). That count includes the bill, every client record and every outside firm. Whole families are taken in rank order. The first family that would pass the cap ends the list, so what is drawn is always the top of the ranking. If the first family alone is too big, its top records that fit are drawn.
- *Firms restored.* Each drawn client gets the registrant (filing firm) of its newest form naming the bill as a firm box, with a solid hired line from that form. A client that files for itself gets no firm box, only the In-house tag.
- *Layout.* On a ranked bill map, the organization column follows the rank, top to bottom, and every organization is shown. The whole map is fitted into view on load, below reading zoom if it has to be. Dollars still set line thickness.

**Why this came up.** For "Who lobbied on H.R. 4346 of the 117th Congress?", the live map showed Xcel Energy, SK hynix's Solidigm, McWane and the Roosevelt Group. It did not show Intel, Micron, TSMC, Texas Instruments, AMD, Applied Materials, GlobalFoundries or Qualcomm. There were two causes. A raw form count favours filers that list dozens of bills on every form. And a company's forms are split across its firms' client records, which rule 3 forbids joining on a name. At stake: the best-known bill of that Congress was drawn without the companies its own forms are about. A fix that joined records on a name would also break a product rule.

**What the stored list shows** (`tests/fixtures/lda/bill-lists/hr4346-117.json`: 507 forms naming the bill, 315 client records, 274 families):

| # | Family | named | forms | Records |
|---|---|---|---|---|
| 1 | intel | 7 | 7 | 4 |
| 2 | xcel energy | 7 | 7 | 1 |
| 3 | business roundtable | 6 | 6 | 5 |
| 4 | edison electric institute | 6 | 6 | 2 |
| 5 | tsmc arizona | 5 | 5 | 3 |
| 6 | applied materials | 4 | 5 | 4 |
| 7 | texas instruments incorporated | 4 | 4 | 2 |
| 8 | general motors | 4 | 4 | 3 |
| 9 | dell technologies | 4 | 4 | 2 |
| 10 | general dynamics | 4 | 4 | 2 |
| 11 | university of louisville | 4 | 4 | 2 |
| 12 | cms energy | 4 | 4 | 1 |

Intel, TSMC Arizona, Applied Materials and Texas Instruments are in the top 12. Micron is 25th. "Taiwan Semiconductor Manufacturing Company (TSMC)" is 39th, kept apart from TSMC Arizona because the names differ. AMD files under two names that differ by a word, so they stay two families. Qualcomm is 136th. GlobalFoundries has no form that the existing match rule accepts: its forms write "CHIPS and Sciences Act", which is not one of the bill's titles, so they are rated a near match and set aside.

Almost every form that names H.R. 4346 also names a title in the same activity. Xcel's text, for example, reads "H.R. 4346, Legislative Branch Appropriations Act, 2022 (includes the CHIPS and Science Act)". So the title key barely separates the filers that list many bills. The families are what lift the chip makers.

**Options.**
1. *Families ranked whole, held to 14 boxes in all, firms counted (chosen).* Cost: for H.R. 4346 only Intel's four records (with three outside firms) and Xcel fit: 9 boxes. The Business Roundtable's five records and four firms would make 18. The map is readable, but it shows two names.
2. *14 client records, with their firms on top.* Cost: about 23 boxes for H.R. 4346, and the fit would need a zoom near 0.4, where the 12px text drops to about 5px.
3. *Skip a family that does not fit and take the next one that does.* Cost: the drawn set is no longer the top of the ranking, so the line's "ranked by" would no longer be true of what is on screen.

For the normalization, the other option was any fuzzy match (edit distance, dropping words in brackets). It would join "Advanced Micro Devices (AMD)" with "Advanced Micro Devices, Inc.", and also names that are not the same company. The rulings forbid it.

**What we chose and why.** Tarik made the rulings: the rank key, families for ranking only, a server that completes the set, about 14 boxes, firms restored, rank-ordered layout, fit on load. Claude chose the details:
- the box count includes the bill and the firms;
- families are taken whole, and the first one that does not fit stops the list;
- a family's records are ordered by the same key, newest first;
- titles lose a trailing year before the phrase test;
- the similar-name line uses the later record's newest form as its reference;
- the line is written by the app, outside the record check, because that check has no rule under which `same_as` passes;
- the exact suffix list, without "Incorporated".

**What we gave up.**
- *Breadth.* A 14-box map of whole families shows few names for a bill with big families. For H.R. 4346 it shows only Intel and Xcel. The status line says how many records were not drawn.
- *Readable zoom on a ranked map.* Fitting every box can take the map below zoom 1, where the smallest text is under the 12px floor in DESIGN.md.
- *A decision control on the line.* The dashed line says the match is not confirmed, and both records stay separate. But there is no confirm or reject button on the map yet: the near-match control lives in the panel, keyed to leads.
- *Typos in titles.* "CHIPS and Sciences Act" does not match, so GlobalFoundries' forms are not counted.
- *Saved maps.* The rank order comes from the ranked notice of the answer just streamed. A saved map reopened later is ordered by dollars again.

**How we'll know if this was right.**
- On the stored list, the top 12 families include Intel, TSMC Arizona, Applied Materials and Texas Instruments, and two names that differ by a word never share a family (`tests/unit/bill/rank.test.ts`).
- A live first answer for H.R. 4346 draws Intel's four records as four boxes, each with its own firm or In-house tag and solid lines that open their filings, joined by dashed similar-name lines. Xcel follows, and no solid line joins two client records.
- The server's completion and the similar-name lines: `tests/unit/api/ask-bill.test.ts` and `tests/unit/map/bill-node.test.ts`.

**What actually happened.**
