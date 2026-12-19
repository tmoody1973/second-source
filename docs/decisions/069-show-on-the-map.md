# 069. Show on the map: a bill's map drawn straight from its lobbying filings, with no model call

**Decision.** A "Show on the map" button on each topic-search bill card and on the walkthrough's last screen opens the workspace and draws that bill's map from its filed lobbying forms, with no model call (no request to the AI model, which costs money and takes about a minute).

**Why this came up.** Judges meet the topic search first: type "guns", pick a bill, walk through five screens about who lobbied on it. The walkthrough ended with "Search the records yourself", which put a question in the ask box and left the person to press Submit and wait for the model. The project's earlier estimate for one first answer (in this feature's design, `docs/superpowers/specs/2026-12-19-show-on-the-map-design.md`) is about $0.30 to $0.50 and a minute or more; this task did not measure it. The map is the product, and the cheapest, fastest path from a topic to the map did not exist. Getting it wrong had two costs. If every press ran the model, a room of judges clicking could drain the AI Gateway credit (the prepaid balance the model calls draw on). If the map drew lines that were not filed forms, it would break rule 1.

**Options.**
- **A. A no-model path inside the existing ask request that draws the map from the bill's filings** (chosen). The server reads the bill's Congress.gov record, counts every lda.gov filing that names the bill (lda.gov is the Senate's lobbying disclosure site), ranks the clients, and draws boxes and lines through the same checks the model's lines go through. Cost: new code in the central ask path; a plainer map than the model's (no written reading of it); lda.gov is still read live for any bill not read in the last day.
- **B. Make "Search the records yourself" run the full model answer automatically.** Cost: by the same earlier estimate, about $0.30 to $0.50 and a minute per press, and every judge's click spends AI Gateway credit.
- **C. Change nothing; the walkthrough stays the only path.** Cost: a person who wants the map has to type or submit a question and wait for the model, which is the thing Tarik asked to fix.

**What we chose and why.** A. Joint: Tarik approved the feature and its design on 2026-12-19; Claude chose A as the way to build it. Every line on the map is still one filed form (rule 1), no model writes anything that reaches the map, and a press costs one reply on the person's daily allowance and no money. It reuses the code that already draws a map from the filings when the model cannot answer, so no new drawing rules were written.

**What we gave up.**
- **The model's reading.** The map has boxes, lines and the bill card, but no written summary, and the app's ranking (by combined filings, at most 14 clients) can pick different firms than the model would.
- **The bill's title in the run's name.** The saved run is called "Who lobbied on S. 1367?", not "Who lobbied on the NO FAKES Act?", because the link carries only the bill's id.
- **Complete maps when lda.gov is busy.** When lda.gov answers only some pages, the map is drawn from the forms it did answer and says the list may be longer. When it answers none, nothing is drawn and the screen says it could not check, never "no records found" (rule 5).
- **A sure first press for an unread bill.** The bill's Congress.gov record has an 8-second wait. In the one live run, Congress.gov took up to 10.3 seconds, so the first press came back "could not check" and gave the reply back. The second press found the record in the record cache (the copy of a source's answer the app keeps for a day) and drew the map.
- **Time.** An unread bill's count reads every filing that names it. For S. 1367 that was 254 filings, 149 lda.gov requests, and 80 seconds, with lda.gov asking the app to wait 27 seconds partway.

**How we'll know if this was right.**
- Across judging, the AI Gateway spend for runs started from "Show on the map" is zero: those runs add replies, and no cents, to the guest rows in `spend_daily` (the table that counts each person's replies and cents per day).
- A judge who presses "Show on the map" gets a map. Count how often a press ends in "could not check" against how often it draws. If more than about one press in five fails on Congress.gov's 8-second wait, the wait is too short for this path.
- Every solid line still opens an lda.gov filing. Spot-check five lines on three bills.

**What actually happened.**
