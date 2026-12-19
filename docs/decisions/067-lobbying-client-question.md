# 067. The committee board asks which lobbying client records count as the company, by their lda.gov ids

**Decision.** For a company resolved by its spellings (decision 066), the board lists the lobbying client records lda.gov returned under names like the company's but not equal to it (for example "ANTHROPIC, PBC" for a typed "Anthropic"), each with its lda.gov client id and how many forms lda.gov holds for it. Nothing is ticked. A person ticks the ones that are the company and presses "Count the ticked records", or presses "None of these". Until someone answers, a lobbyists cell with nothing counted says "Not counted", never "No records found".

The parts:

- `lib/sources/lda.ts` `lobbyistsOnClientForms` takes `clientIds`: a client record counts if its name is the company's (the existing name rule) or its lda.gov client id was confirmed by a person. Each near client now carries its form count (filings by unique id).
- `lib/money/board/clients.ts` builds the question, the `not_counted` lobbyists cell (a new cell kind, only in the lobbyists column) and the words. `components/evidence/committee-board/ClientQuestion.tsx` draws it on the board.
- `lib/ask/committee-resolve.ts` `clientChoice` checks an answer; `lib/ask/committee-board-run.ts` rebuilds the board with it.

**Why this came up.** lda.gov's client search matches by substring, so asking for "Anthropic" returns forms filed for "ANTHROPIC, PBC" and for "AQUIA GROUP ON BEHALF OF ANTHROPIC, PBC". The name rule (rule 3: names never merge on a name match alone) rightly does not count either. But the board then said "No records found" in the lobbyists column while lda.gov held forms the person never got to judge. That broke rule 5 the other way: it reported an absence that was really an unasked question. Getting it wrong either hides real lobbying (say nothing) or merges a different client (count on a name match).

**Options.**
- **A. Only change the words.** A new "Not counted" cell, no way to count. Cheap and honest, but the person can never get the lobbying column for that company.
- **B. A person-confirmed client step, by lda.gov client id (chosen).** The near client records listed on the board, ticked by a person, counted by id. One more press and one more live read per confirmed set.
- **C. Loosen the name rule** (for example, treat PBC like Inc). Silent, and it would merge records on a name, which rule 3 forbids.

**What we chose and why.** A and B together, ruled by Claude as controller; Tarik can veto. The specific calls:

1. **Identity is the lda.gov client id, never the name.** The answer travels as ids; the server looks the names up on its own list.
2. **Trust.** An answer is checked on the server against the client records listed on the newest board in this investigation's own saved log (read only by its owner, as the spelling check in decision 066). More than 25 ids, an id not on that list, or no board with a client question gives one plain line and reads nothing. The request body takes client ids only with a committee box press.
3. **The first answer wins.** The answer is saved on the board itself (the board statement carries the ticked ids). Any later press, or a later different answer from another tab, gets the first saved answer, as the PAC answer does (decision 063). It reads nothing new on the day that answer's board was read, because those reads are kept for the day; a press on a later day (a reopened investigation, say) is a cache miss, reads again and takes a live board. A later re-pick of spellings in the same investigation keeps the answer too, and so does only that company: an answer saved for one company never applies to a question about another company in the same investigation.
4. **Cache key.** The resolved company's slug (the cache key part, a hash: a short fingerprint of the text, the same text always giving the same fingerprint) now also covers the sorted confirmed client ids, only when there are any. So "None of these" and "not answered yet" share the unanswered board's kept reads, and each confirmed set has its own kept board for the day.
5. **Budget.** The confirm counts one reply on the guest's daily allowance. It takes one of the hour's live boards only when its reads are not kept for today: the first time a set is confirmed that day. The reads it needs are the whole committee money read again under the new key: FEC's employer gifts for the ticked spellings, lda.gov's client search for the company name, and one LD-203 read (the twice-yearly report in which each lobbyist lists their own political gifts) per lobbyist newly counted. Only the lda.gov parts differ from the unanswered board; reading FEC again is the known cost of keeping one key per board (the upgrade is kept reads per source). "None of these" has the same key as the unanswered board, so on the day that board was read it reads nothing new and takes no slot; on a later day it is a cache miss like any other press. The hourly cap and its refusal (decisions 064 and 066) are unchanged.
6. **The map.** It changes only through the server's own drawing: a confirmed client's forms are now in the money, so the map draws that client's box (and its lines, when its lobbyists' gifts reach a member) the same way as any counted client, through the same checks (decision 062's trust boundary). Nothing extra is drawn by the browser.

**What a person sees.**
- **Live, unanswered:** the board's lobbyists cells read "Not counted: lda.gov lists 2 client records with a name like Anthropic, and none is Anthropic as typed", the column key says the same, and below the PAC area the question "Which lobbying client records count as Anthropic?" lists each client record with "N forms on file (lda.gov)" when known, unticked. "Count the ticked records" is disabled with a plain line until one is ticked. In "How this was counted", the count of lobbyists' gifts that matched no member says it counts only the lobbyists already counted.
- **Answered:** one line, for example "A person confirmed ANTHROPIC, PBC as Anthropic: lobbyists named on those client records' forms are counted.", or "A person answered that none of these client records is Anthropic, so their lobbyists are not counted." The cells then say what the records say, including "No records found".
- **A saved or shared copy:** no control. Unanswered, it says "The person who saved this had not answered, so the lobbyists on these client records' forms are not counted." Its footer also names the spellings the board was built from and says any other spelling FEC listed was not counted.

**What we gave up.**
- **One more press** for a company whose lobbying is filed under a longer client name.
- **A second full read** (FEC included) the first time a client set is confirmed each day.
- **Near clients the search does not return.** The list is what lda.gov's substring search gave for the typed name; a client filed under a name without those letters is never offered.
- **Changing an answer.** The first answer stays for the investigation. Asking the question again starts a new investigation with a fresh question.

**How we'll know if this was right.** Ask about a company resolved by its spellings whose lobbying is filed under a longer name. Before answering, no lobbyists cell should say "No records found". Tick one client record, confirm, and open the forms behind each counted lobbyist: each should be filed for one of the ticked client ids. Then, the same day, press "None of these" in a fresh investigation and check that the hour's live-board count did not move.

**What actually happened.**
