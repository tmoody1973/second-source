# 063. The committee board's request path: answered from records with no model call, the PAC answer carried by the request

**Decision.** A question shaped like "Which Senate Banking members appear in Anthropic's money records?", and any press on a committee box, is answered by the server alone (`lib/ask/committee-board-run.ts`). It reads the money and the PAC evidence, builds the board (decision 060) and the map (decision 062), and sends them on the same NDJSON event stream (one JSON event per line) a first answer uses. No model runs. The person's yes or no to "Is this PAC the company's?" travels with the next request and is kept in the investigation's own saved log as a `committee_confirm` event.

**Why this came up.** Tasks 1 to 7 built the money read, the board and the map, but nothing in the app could reach them. Wiring them in meant choosing where the PAC answer lives, whether a second request reuses the first read, how many boxes one answer may draw, and what a saved copy says about an answer its reader never gave. Getting any of these wrong could draw a PAC line nobody confirmed (rule 3), charge for a model that never ran, cut a committee's map short without saying so, or show a reader "You said this PAC is not Anthropic's" when they said nothing.

Code names used below: `checkStream` (the code that checks every map line before it is drawn), `committeeMapChecks` (the checks decision 062 gives for the server's own map lines), `committee_confirm` (the new event that carries the PAC question and its answer), `committee_map` (the new event that says how many members the map held back), `near_match_decisions` (the table that stores a person's answer to a name match between two boxes on the map).

**Options and choices.**

1. **Where the PAC answer lives.**
   - A. Store it in `near_match_decisions`, like other near matches. Cost: that table needs both boxes saved on the map, and the PAC box is not drawn until the answer is yes (decision 062). It would need a fake box first.
   - B. **Chosen.** The browser keeps the answer and sends it as `pacAnswer` with the next committee box press. The server rebuilds with it and sends a `committee_confirm` event, which is saved in the investigation's log. A reload replays the log, so the browser knows the answer again. Cost: the server trusts the browser's yes or no. That is acceptable here because the answer is the person's own and only changes what that person's board shows. It never merges records, and every PAC line still passes `checkStream` against the PAC's own Schedule B rows.
   - C. A new table for board answers. Cost: a migration for a value the log already holds.

2. **Reusing the read inside one session.**
   - A. Keep the first read in server memory for the yes or no that follows. Cost: Vercel functions keep no memory between requests that can be relied on, and the repo has no such pattern.
   - B. **Chosen.** Read again through the same function on each request. A press after an answer costs a second full read (about 50 FEC and 100 lda.gov calls live). Task 9's cache removes that cost. No cache is built here.

3. **The box cap.** The money is read for the company's candidate PAC whatever the answer, and the map is checked by `checkStream` with `committeeMapChecks` for those very lines, tagged as written by the app. The cap is 34 new boxes (`COMMITTEE_MAP_MAX_NEW_NODES`): the largest Senate committee in the roster snapshot has 28 seats (Commerce and Appropriations), plus the PAC, the committee and up to four client records. Anything over the cap shows on the existing "N boxes not drawn" status line, never dropped silently. Members held back because a channel could not be read in full get a new status line: "N members not drawn: a channel of their records could not be read, or was read only in part" (plain: "N senators not drawn: some of their records could not be read in full").

4. **Replay wording.** The board carries a second set of words, `saved`, written in the third person in both voices ("The person who saved this answered no...", "Not shown: no one answered the PAC question before this was saved"). A saved copy or a shared link shows those words and no Yes or No buttons. A live board shows the builder's own words and buttons. A board drawn with neither (a test render) shows the builder's words and no buttons.

5. **Charging.** A board makes no model call, so the model-reply charge is not taken. The one-request-at-a-time lease per guest still applies. Limits for live boards are Task 9's.

6. **Questions it cannot answer.** A question of the board's shape about a committee or company with no records set up gets one plain line ("I do not have records set up for that.") with no read, no guess and no investigation. Anything else goes to the model as before.

7. **A member box.** The member card (MemberProfile) is built from a bill's record, and a committee map has no bill. A member box press therefore gets a short app-written panel that points to the member's row on the committee board. It does not call `/api/tap` (the model's branch). Neither does a committee box press.
   - **Only on a board's map (fix round 1).** The model can draw member boxes on a bill or lobbying map too. On a map that was not started as a committee board question, a member or committee box gets one plain line instead: "This map was not started as a committee board question", with an example question to ask. We did not hand the press back to the old path, because that path would show a "could not check lda.gov" card with a Try again button that can never help. Cost: a member box on a bill map has no panel of its own.

8. **The first answer wins (fix round 1).** The server reads the investigation's saved log before it builds a board. If a yes or no is already saved for that committee, that answer is used, and any later answer in the request is ignored. So a second tab, or a hand-built request, cannot leave a "PAC, confirmed by a person" box on the map next to a board that says "answered no". Costs: a person who pressed the wrong button cannot change their answer in this investigation, and has to ask the question again. Each committee box press also reads the log once more. Two presses sent at the very same moment can both find nothing saved, and the one saved first then wins from the next press on. A press after an answer still reads the money again, as in choice 2; nothing is cached.

**What we chose and why.** The options marked chosen above. Decided by Claude as controller; Tarik can veto. Each choice keeps the board free of model calls and keeps the PAC line off the map until a person says yes.

**What we gave up.**
- The server takes the person's yes or no from the request, so a hand-built request can show a board as confirmed. It cannot add a line that the PAC's filed rows do not back.
- Every press after an answer reads everything again until Task 9's cache.
- Live board reads are not charged or limited yet. A guest can run them one at a time without limit.
- A member box has no member card of its own.
- An answer cannot be changed inside an investigation (choice 8).

**How we'll know if this was right.** `tests/unit/ask/committee-board-run.test.ts` runs the request path on the recordings with a model that throws if called. It checks the order of events, that no PAC box appears before yes, that the PAC box and lines appear after yes and not after no, the plain error, the plain answer, aborts and the held-back note. A 24-seat board scaled up in memory from the recordings made 72,069 bytes of saved log for a first answer plus a yes, against a 1,000,000-byte share cap. `tests/unit/workspace/committee-tap.test.tsx` and `tests/e2e/committee-tap.spec.ts` check that Yes goes back with the committee box, that `/api/tap` is never called, and that a saved copy makes no request and never says "you". On a live run, answer yes and open a PAC line: it should open a Schedule B row the PAC filed.

**What actually happened.**
