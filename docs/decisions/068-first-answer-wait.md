# 068. The first answer's wait: the end comes when the panel is complete, the search step says what it is waiting on, and the server does not draw the bill box early

**Decision.** Three calls about the wait for a first answer (the model path: one sentence in, a map and a panel streamed back):

1. **The tail after the panel.** The stream's `done` (the event that tells the screen the answer has ended) waited 14 to 20 seconds after the panel looked finished. The time went to the dropped-lead check, which reads each lead the search raised, one after another, to find the dropped ones and show them (rule 6). Those reads now run side by side. Nothing is moved after `done`: the dropped-lead cards are part of the panel, and the saves after them took about half a second.
2. **What the search step says while it runs.** The search step in the "Working on it" list now says how long lda.gov asked us to wait ("lda.gov asked us to wait 38 s") and how many of the bill's filings it has read so far ("75 filings read so far"), while it runs, not only after.
3. **The bill box and card in the first seconds.** The server does not draw the bill's box on the map before the model does. The card the server already sends for a question that names a bill number stays as it is.

**Why this came up.** One measured live first answer (Dec 18, "Who started lobbying on the NO FAKES bills this year?") took 69 seconds. The panel text was on screen at about 49 seconds, but the screen said "FILLING YOUR PANEL" for another 19.5 seconds. The lda.gov search took 25.5 seconds with no reason on screen until it ended. A visitor who sees a finished panel still marked busy, or a step that sits for 25 seconds with no explanation, has no way to tell a slow source from a broken app.

**What the code showed.** A timer on each step after the model's reply (numbers only) on a second live run (Dec 19, same question): the reply took 22.3 s, then the dropped-lead check 14.3 s, settling the cost 0.18 s, saving the map 0.12 s, saving the hunts 0.13 s. The search had raised 79 possible leads; each one took three database reads in a row. The check also sent four panel statements at the end (the dropped-lead cards and the panel's list again), so the panel really was not complete until then.

**Options for the tail.**
- **A. Send `done` before the slow step and finish it after the response closes** (Next's `after()`, which runs work once the response is sent). Cost: the dropped-lead cards would arrive after the screen said the answer ended, or not at all; rule 6 says a dropped lead stays visible.
- **B. Keep the order and make the busy line name the wait** ("checking which leads were dropped"). Cost: the visitor still waits 14 seconds for a check that is mostly database round trips.
- **C. Keep the order and make the check fast** (chosen): read the leads side by side on the database pool's connections. Cost: up to 79 reads queue on about ten connections at once; one search that raises hundreds of leads would want a single batched query instead (noted in the code).

**Options for the search step.**
- **A. Use the panel's `source_wait` event** (a stream event that says lda.gov asked the app to wait), as the brief suggested. Cost: it does not work for this search. The agent's tools run in the agent's own process (on Vercel, its own function), and lda.gov's wait is heard only in the process that made the request. The app's process never hears the search's waits.
- **B. Have the search report from where it runs** (chosen): the search tool becomes a generator (code that hands back values as it goes) and sends eve `call.progress` snapshots (the agent framework's way for a tool to report before it finishes) with the last wait lda.gov asked for and the count of the bill's filings read so far. The app turns each snapshot into the same running-row fields the bill card's count row already uses. Only the tool's final result reaches the model, so the model, its prompt and its cost do not change. Cost: the search tool's code changed shape; a count appears only for bill searches, after each group of searches is saved (up to four times), not page by page; a topic search shows no count.
- **C. Show nothing until the step ends.** Cost: the 25-second silence stays.

**Options for the early bill box and card.**
- **A. Draw nothing early** (chosen, the default). Cost: the map stays empty until the model's first statement (18.6 s on the second run; 41.8 s on the first).
- **B. Draw the bill box from the question as soon as the request arrives,** as a statement marked `by: "app"`, and stop the model's later statements from redeclaring it. Cost: it works only when the question names a bill number; "the NO FAKES bills" names none, so the measured question would gain nothing. The model would have to be told the box is already drawn (a prompt change, which this task may not make), or its own box for the same bill would have to be dropped in the checker, which changes what the model's lines attach to. The card already reaches the panel in the first seconds for a question with a number.
- **C. Draw the box once the agent's first search says which bill it found.** Cost: the same checker and prompt questions as B, a few seconds later.

**What we chose and why.** C for the tail, B for the search step, A for the bill box. Decided by Claude as controller; Tarik can veto. The tail was a check that must finish before the answer is complete, so the fix makes it fast instead of hiding it. The search step's numbers are the ones the search itself reports; none is estimated. The early box would help only some questions and needs a prompt or checker change this task rules out.

**What we gave up.**
- **A live count for topic searches.** Only a bill search reports filings read so far.
- **Page-by-page counts.** The count moves when a group of searches is saved, so it can sit still while lda.gov holds a group.
- **An earlier first box on the map.** The map still waits for the model.
- **Old saved waits.** A replay or a shared link shows no wait and no running count; those were live only (rule 7).

**How we'll know if this was right.** Run the timed script (`.superpowers/sdd/2026-12-18-committee-board/timed-run.mjs`) on a fresh build. `done` should come within about two seconds of the last panel statement, and the server log line "ask: after the reply" should show `dropped_leads` well under a second. Then ask a bill question while lda.gov is limiting requests: the search row should say "lda.gov asked us to wait N s" while it runs, and the filings read so far should never be more than the row's final "read" or "found" count by more than the filings a question's own filters leave out.

**What actually happened.**
