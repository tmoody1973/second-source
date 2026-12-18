# 040. A bill map is never left empty by a slow lda.gov: the search answers within 20 s, the server finishes any map the model did not, and a bill map holds 14 boxes, 2 a family

**Decision.** Five changes, from the job of 2026-12-18 after "Who lobbied on the NO FAKES Act (S. 1367)?" drew an empty map live:
- *The agent's bill search has a time budget of 20 s* (`SEARCH_BUDGET_MS`, `agent/lib/deps.ts`). At 20 s it answers with the filings read so far, newest first, marked busy (lda.gov's "source_busy"), and the read goes on in the background for the card and the next caller. A search waiting on another caller's read (the shared read of decision 037) gets the same budget and the same partial answer. It never waits out a Retry-After (the seconds lda.gov asks a client to pause after too many requests) behind another read. When nothing has been read by then, it says "could not check".
- *The server finishes the map whenever the model did not* (`finishMap`, `lib/ask/run.ts`). When the model's reply is cut off, ends with no box, or fails, and the search ranked its records, the server draws them at once with the same builders and the same record check. When the search ranked nothing, it draws from the card's count. Either way the map's notice says "Drawn from the records alone, without the model", and a cut-off still says the reply was cut off. Before, a cut-off skipped this step entirely.
- *The cancel at about 45 s is named.* No timer cancels a turn at 45 s. On the owner's run (eve run `wrun_01MA447HS3JZDDWR81AT09H534`), the model's stream to the app ended at about 37 s without the turn finishing. The app's reader then threw "reply cut off (no done)" (`lib/ask/eve-events.ts`), and the app's own session code sent eve a cancel (`lib/ask/eve-session.ts`, logged by eve at 08:28:30 from `second-source:app`). eve stopped the turn at 08:28:39, about 46 s in. The cut-off is now logged ("ask: the reply was cut off (no_done)"), and the cancel path ends with the map from the records and the cut-off message, not an empty canvas.
- *14 organization boxes, at most 2 records a family* (`MAP_ORG_CAP`, `FAMILY_MAX` in `lib/bill/rank.ts`). This amends decision 039's 12 and 3. Decision 039 reported that its numbers could not fit the seven named CHIPS families; 2 a family fits seven families in 14 boxes.
- *Similar-name answers, said plainly to a screen reader.* After Not the same hides a dashed line, a polite live region (text a screen reader reads out when it changes, without interrupting) says "Line hidden: you said A and B are not the same. Both boxes stay on the map." After a reload, a different answer on a pair already answered says "You already answered this pair on this map: not the same. That answer stays; it cannot be changed." The same answer again is accepted. Any other failure says "Your answer could not be saved. Try again." and is no longer called a decided pair.

**Why this came up.** On the owner's S. 1367 run the map stayed empty. The evidence, from eve's run log (`.eve/.workflow-data/world.db`) and the dev database's `sync_runs` table:
- The question arrived at 08:27:53. The card's count started the one shared read of S. 1367 (`bills-newest/119/s1367/NO FAKES Act`). The agent's search found that read running and waited on it, with no limit.
- S. 1367 needs its title pages and 105 amendment lookups, more than lda.gov's 120 requests a minute. The read finished at 08:29:17, about 81 s after the question, with 271 forms.
- The model's stream ended at about 37 s while the search was still waiting. The app called that a cut-off and cancelled the turn, as above.
- The run code then skipped the map from the records on any cut-off, so nothing was drawn, although the server read 271 forms 44 s later.

Why the stream ended at 37 s is not proven. Runs with a stand-in model and no spend did not reproduce it: a search that sleeps 45 s, a 45 s block of the server's event loop, and a cold read with two injected 429s (lda.gov's "too many requests") all kept the stream open, with eve's heartbeat line every 10 s. What is in place does not depend on the cause: the search answers before the stream can go quiet for long, and a cut-off draws the map anyway. At stake: a person who asks about a real bill sees a blank canvas while the server holds the answer.

**Why 20 s.** eve's client treats 30 s with no stream line as a dropped stream (`readNdjsonStream`, `idleTimeoutMs` 30 000, in `eve/dist/src/client/open-stream.js`). On the owner's run, the reply ended about 35 s after the search began. A 20 s budget leaves the model's next step room to start well inside both. Before the shared read, the first box came at about 16 s, and lda.gov's Retry-After alone was 38 to 49 s, so waiting one out cannot fit. A shorter budget (10 s) would cut more warm-but-slow reads short; a longer one (30 s) meets the idle limit.

**Options.**
1. *A 20 s budget, and the server finishes the map (chosen).* Cost: on a slow lda.gov, the model sees only part of the list, marked busy, and a cold read that has saved nothing yet gives the model nothing. The map then comes from the card's read, which can take as long as lda.gov does.
2. *Only finish the map on the server, no budget.* Cost: the model's step still waits behind a read of 80 s or more, so the stream goes quiet and the reply is cut off every time lda.gov is slow; the model never writes its panel.
3. *Raise eve's idle limit or keep the stream busy with heartbeats from the tool.* Cost: it hides the wait instead of ending it, and depends on eve internals that the app does not own.

**What we chose and why.** Claude chose the budget and its number, the partial answer marked busy, completing the map on every cut-off, no-box or failed reply, and the plain wording. The family numbers 14 and 2 come from the job, which took the second of decision 039's two options. Claude kept every line through the same record check: a solid line is still one filed record, and the records map draws no similar-name line as solid.

**What we gave up.**
- *The model's view of the whole list on a slow day.* At 20 s the model ranks from what was read, so its boxes and its panel can miss filings the read finds later. The map's count line says how many were read.
- *Speed on a cold, slow read.* When lda.gov is slow from the first request, the map waits for the card's read. In the test below, with every lda.gov request slowed to 1.5 s and a 38 s Retry-After, the map came at 130 s.
- *Three records a family.* Intel, Business Roundtable and the other large families now show 2 records each, with the note "N more records with similar names not drawn".
- *A cause.* Why the owner's stream ended at 37 s is still unknown; a lda.gov rate budget used up by back-to-back runs is a suspect, not a finding.

**How we'll know if this was right.**
- `tests/unit/api/ask-bill.test.ts`: a cut-off before any box, and a reply with no box, draw the map from the card's records; a cut-off after the search ranked its records draws those at once; each is tagged as drawn from the records.
- `tests/unit/records/cache.test.ts` and `tests/unit/agent/bill-search.test.ts`: a read past its budget answers with what it read, newest first and marked busy, also while waiting on another caller's read.
- `tests/unit/bill/rank.test.ts`: 14 records, at most 2 a family.
- `tests/unit/components/map.test.tsx` and `tests/unit/api/tools.test.ts`: the live region names both boxes; a different answer is refused in plain words naming the saved one.
- `tests/e2e/first-view.spec.ts`: on the recorded live S. 1367 stream, the bill box and the top of the ranking stay in view while the server's second batch arrives and when the answer is done. It fails on the framing before commit 77ba8e2.
- Live, 2026-12-18: S. 1367 drew 22 boxes, first box at 16 s, done at 31 s, 24 of 24 solid lines on an lda.gov filing that names the bill. H.R. 4346 (117th) drew 8 families in 14 organization boxes, with the bill and Intel in view from the first box to the end. With a stand-in model and a slowed lda.gov, S. 1367's search answered at 21 s and the server drew 22 boxes from the records.

**What actually happened.**
