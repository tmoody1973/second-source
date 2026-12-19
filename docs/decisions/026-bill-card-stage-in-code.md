# 026. The bill card is written by the server, and the bill's stage is worked out in code from Congress.gov's actions

**Decision.** When anyone opens a bill's side panel, the server reads the bill's Congress.gov record and writes a bill card itself: Congress's own summary, the sponsor and co-sponsors, where the bill is in the process, and the lobbying forms in the panel that name it per quarter. The card is an OpenUI component (`BillTimeline`), so "Show the code" shows it in the program. Code decides the bill's stage; the model never does.

**Why this came up.** Tarik clicked a bill on the map and asked why the panel did not say what the bill is, who sponsored it, or where it stands. Until now the panel showed a one-line description only when the bill's record happened to be in the cache already. The card will be in the demo video, and the stage is the kind of fact a reader takes on trust. If the model got it wrong (for example, calling a bill "passed" when it only passed one chamber), the screen would state something the record does not say.

**Options.**
1. *Give the model the Congress.gov record and let it write the card.* Least code. But the model would be reading a list of up to hundreds of actions and summing it up. That is how a vote in one chamber turns into "passed".
2. *Have the server write the whole card, the stage worked out by rules over the actions.* The server would also count the forms per quarter and write every sentence. Congress.gov marks each action with a code (8000 "passed House", 17000 "passed Senate", 36000 "became law"). The rules read those codes, and the action text when there is no code. It is more code: the rules have to cover simple, concurrent and joint resolutions, constitutional amendments, vetoes, failed votes and a Congress that ended.
3. *Use Congress.gov's own one-line "latest action" only.* Simple and always right, but it gives no track, no "you are here", and no sense of what comes next.

**What we chose and why.** Option 2. Claude chose it, as the brief asked ("the stage is computed by code from Congress.gov actions, never by the model"). The rules are in `lib/bill/track.ts`, tested against six real records: S. 2455 and S. 1367 (in committee), S. 4591 (reported), S. 146 (became law), H.J.Res. 30 of the 118th (vetoed, override failed) and S.Res. 1 (agreed to). The sentences for each step are in `lib/bill/words.ts`, in both wordings. The card goes out ahead of the model as `bill_card = BillTimeline(...)`, the same way the figures do (decision 021). Any BillTimeline the model writes itself is dropped. The record is cached under the same key the agent's bill lookup uses, so one read serves both.

**What we gave up.**
- *Unusual paths.* The rules cover the common ones. A bill passed as part of another bill, or one the two chambers pass in different versions and then reconcile, shows the steps the record marks and no more.
- *Waiting time.* The card waits up to 8 seconds for Congress.gov on a bill that is not cached. When the wait runs out, the card says Congress.gov did not answer.
- *The dials.* The lobbying bars count every form the panel read, not only the ones the date and amount dials keep.
- *Photos.* They come from a volunteer-run mirror of the official portraits (github.com/unitedstates/images). If it goes away, every card shows "No photo".

**How we'll know if this was right.** Pick any ten bills on real maps, including one that became law and one that was vetoed. Compare each card's "you are here" with the bill's Congress.gov page: all ten should match. No card should state a stage that the Congress.gov actions do not show.

**What actually happened.**
