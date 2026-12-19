# 065. The saved committee board example, and the board a refused live board falls back on

**Decision.** The Senate Banking committee board for Anthropic is the home page's third saved example. It was made the way the first two were: the question asked live on a local production build against the Neon dev branch, the PAC question answered yes in the app, and the app's own Share button pressed. The share's id is `QzybFoys35J4GZfOWKjGJw`. When the hourly limit on fresh boards or a visitor's daily allowance refuses a fresh committee board, the server now shows this saved board instead of the limit line alone. A note above it opens with the refusal's own line, then says whether the board answers the question asked and when its filings were read. The limit line itself still follows the board. A refusal is never saved in the visitor's investigation log. The example's investigation row is owned by `example:saved-examples`, an owner no visitor can ever hold. The share row exists on the dev branch only. Copying it to production needs Tarik's approval; the SQL is below and has not been run anywhere.

**Re-recorded 2026-12-19 (final review fix wave).** The first recording (share `QuTlB-WtUXfcymrEIC_B5A`, read at 12:12 am Eastern) showed "no lobbyists' gifts" for 8 seats while lda.gov listed a client with a name close to Anthropic's that is not one of its confirmed names; those cells now say "not counted" (rule 5). The board was read again the same way, once: a local production build on the Neon dev branch, model and Monid keys set to invalid values, a fresh browser, the question typed, Yes pressed on the PAC question, Share pressed. The live read took about 141 s and read the filings at 3:19 am Eastern; the Yes came from the day's kept reads (13 ms). Three `/api/` requests in all. Per channel, 24 seats: employees' gifts 9 figures and 15 none; PAC 12 and 12; lobbyists' gifts 16 figures and 8 not counted, none "none"; no "could not check" anywhere. The new share id is below; the old dev row is left in place, unused. The production SQL below is updated to the new row and still has not been run.

**Why this came up.** Task 10 of the committee board plan asked for the saved example. Task 9's review added three conditions. First, the saved board shown for a refusal must never be labelled as a committee or company it is not. Second, it must read as a saved copy, with its original read time, never as a board read just now (rule 5). Third, the board cache (`committee_board_cache`, the table that keeps a day's reads) needed a version number, so a row stored in an older shape is read again instead of being trusted. What was at stake: a visitor refused at the limit could otherwise see one committee's board under another committee's name, or an earlier read presented as fresh. Either would be a false statement on screen.

Code names used below: `shares` (the table of shared links, one frozen copy of an investigation per row), `investigations` (the table each share row points to), `fallbackBoard` (the hook Task 9 left for a saved board), `readShare` (the function that reads a share row), `savedView` (the function that swaps "you" for "the person who saved this" in a board's PAC wording), `BOARD_CACHE_VERSION` (the number now stored inside each cache row's payload), `EXAMPLE_OWNER` (the owner string `example:saved-examples` in `lib/examples.ts`), `ss_guest` (the visitor's guest cookie, which the app accepts as an owner whenever it holds any UUID; it is not signed).

**Options and choices.**

1. **Where the fallback board comes from.**
   - A. Rebuild a board from cached reads, as Task 9's hook first assumed. Cost: the cache keeps only today's reads, so the fallback would be missing exactly when the cache is empty, and a rebuilt board would be labelled with whatever was asked.
   - B. **Chosen.** Replay the board statement the server itself sent on the saved example's live run, read back out of that share in the database. Cost: one share row read (about 340 KB) per refused request. Nothing else is read: no FEC, no lda.gov, no model.

2. **When the saved board does not match the question.**
   - A. Show the saved board only for the same committee and company, and the limit line alone otherwise. Cost: most refused visitors would see nothing.
   - B. **Chosen.** Always draw the saved board under its own committee, company and PAC answer, with a plain note. Every note opens with the refusal's own line, for example "You've used today's free answers. They reset at midnight Eastern." It goes on: "No fresh board was built, so…". Same committee and company: "…so this is the saved example board for the same committee and company, saved Dec 19, 2026." A different committee or company: "…so this is a saved example for a different question, "…", saved Dec 19, 2026. It is not a board for Senate Committee on Finance and Anthropic." Same committee, but the visitor answered the PAC question differently: the note says the board's PAC column follows the saver's answer, not the visitor's. Every note ends with the board's own read line, such as "Read from the FEC and lda.gov filings on 2026-12-19 at 12:12 am Eastern." Cost: a visitor who asked about Finance sees a Banking board, though the note says so first. The note is long, and the limit line now appears twice, at the top of the note and after the board. It stays after the board because the browser draws nothing after a limit notice.

3. **Saved-copy wording in a live session.** The board's PAC wording normally switches to "the person who saved this" only on a shared link. The server now applies the same `savedView` to the fallback board before sending it, so a live visitor also reads "The person who saved this answered yes." and never "You said". The function moved out of the component into `lib/money/board/saved-view.ts` so both sides use the same one. No map is drawn, no PAC answer is saved for the visitor, and no investigation is made for a refused first answer.

4a. **Refusals are not saved in the log.** At first, a refused box press was saved like any other panel request, because the press already has an investigation. That put the 163 KB board into the visitor's log on every press. A refusal for a used-up allowance costs nothing, so pressing again and again would grow the database without limit. After about six presses, the investigation would also pass the share size cap and could no longer be shared.
   - A. Save refusals, but without the board. Cost: a reload would show a panel with only the limit line.
   - B. **Chosen.** A refusal is never saved, whether it is a first answer or a box press: the request path marks it `record: false`, and the handler skips the log. Cost: a reload or a shared link after a refused press shows the last real board, not the saved example or the refusal. The refusal leaves no trace in the visitor's history.

4. **The cache version.** A version number inside the stored payload, not a new column. Migration 0014 is already applied to dev, and a column would need another migration. Any row with another version, or none, is treated as a miss and replaced on the next write. Cost: the check lives in code, not in the database.

5. **Which share id the code names.**
   - A. A production-only id, made by repeating the live run against production. Cost: a live run of about 51 FEC and 99 lda.gov calls against production, and a second, different copy of the data.
   - B. **Recommended.** The dev id, `QzybFoys35J4GZfOWKjGJw`, with its share row copied to production unchanged and its investigation row copied with the owner set to `EXAMPLE_OWNER`. Cost: in production, the investigation row's owner differs from dev's.

6. **Who owns the example's investigation row.** A link can be deleted by the owner of its investigation, and ownership is an exact match on the owner string. The `ss_guest` cookie is not signed, so any guest id that becomes public can be claimed by setting the cookie.
   - A. Copy the dev owner, the test browser's guest id. Cost: that id was in this document, so anyone could set the cookie and delete the third card and the refused-board fallback.
   - B. **Chosen.** `example:saved-examples` (`EXAMPLE_OWNER`). The app only ever writes `guest:<uuid>` (from the cookie, which must be a UUID) or `user:<id>` (an account), so no cookie and no account can produce this owner. Nobody can reopen, share again or delete the example through the app. `tests/unit/api/share.test.ts` checks that forged cookies, including the owner string itself and its tail, cannot delete such a link. Cost: removing the example means a database change by hand.
   - Until the copy is made, production visitors see the third card on the home page, and opening it shows "Link not found". A refused board falls back to the limit line alone, as before this decision. It never shows an invented board.

**The production SQL (not run; for Tarik's approval).** Read out of dev, read-only, on 2026-12-19. `tests/fixtures/shares/committee-board-ssbk-anthropic.json` holds the snapshot. A read-only query on dev confirmed `snapshot = <fixture snapshot>::jsonb` is true (dev `md5(snapshot::text)` = `505790e851fd0ffb4f251ed1525ca929`). The fixture file's sha256 is `489efe3c0699c233897b4238beae93b361691e6aa4d614ef4f4b570906397d04`. First check that the production database has the `shares` table (migrations 0009 to 0011, as decision 043 and Task 27 noted). Run from the repo root. The snapshot goes through a temporary file, not a command-line argument, because it is about 340 KB; the file is removed afterwards.

```sh
SNAP="$(mktemp)"
trap 'rm -f "$SNAP"' EXIT
node -e 'process.stdout.write(JSON.stringify(JSON.parse(require("fs").readFileSync("tests/fixtures/shares/committee-board-ssbk-anthropic.json","utf8")).snapshot))' > "$SNAP"
SNAP="$SNAP" psql "$PRODUCTION_DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
\set snap `cat "$SNAP"`
BEGIN;
INSERT INTO investigations (id, owner, title, start_question, person_setting, updated_at)
VALUES ('bf4222bb-a099-4998-9b8b-10fb7517755a', 'example:saved-examples',
        'Which Senate Banking members appear in Anthropic''s money records?',
        'Which Senate Banking members appear in Anthropic''s money records?',
        'everyone', '2026-12-19T08:22:06.062Z')
ON CONFLICT (id) DO NOTHING;
INSERT INTO shares (id, investigation_id, snapshot, bytes, created_at)
VALUES ('QzybFoys35J4GZfOWKjGJw', 'bf4222bb-a099-4998-9b8b-10fb7517755a', :'snap'::jsonb, 344653, '2026-12-19T08:22:09.963Z')
ON CONFLICT (id) DO NOTHING;
SELECT id, bytes, md5(snapshot::text) FROM shares WHERE id = 'QzybFoys35J4GZfOWKjGJw';
COMMIT;
SQL
```

The final SELECT should print bytes 344653 and md5 `505790e851fd0ffb4f251ed1525ca929`. The investigation row has to go in first, because `shares.investigation_id` is a foreign key with `on delete cascade`. Deleting that investigation row would delete the saved example.

**What we chose and why.** The options marked chosen and recommended above. Decided by Claude as controller; Tarik can veto. A refused visitor sees real saved records, labelled for what they are, with their read time. Nothing in the fallback can relabel a board, and nothing on that path reads a source or calls a model.

**What we gave up.**
- A visitor refused for Finance, or for another company, sees a Banking and Anthropic board. The note says it is a different question, but the board is not what they asked for.
- The saved board is the one from 2026-12-19. It grows staler every day, and the note and footer say how old it is. Re-recording it means another live run and another production copy.
- In the browser, the limit notice itself still comes after a board about 9,000 pixels tall. Its words are now also the first sentence of the note above the board, so the reason is on the first screen, said twice.
- A refused press leaves no trace in the visitor's saved history (4a).
- Each refused request reads the share row (about 340 KB) from the database. There is no in-process memo.
- Production shows a "Link not found" third card until the SQL above is run.

**How we'll know if this was right.** `tests/unit/examples/committee-board.test.ts` opens the real share from an in-memory database with `fetch` and every model hook throwing. It checks that the share replays with the map and the board, fits the 1 MB cap (344,653 bytes), contains none of the banned phrases, shows the saved-copy wording and the read time, and that every figure is its own filings' sum, with no total field anywhere. It also runs the handler's default fallback for a matching and a non-matching question, a refused box press pressed three times that leaves the log empty, and a database with no share row (the limit line alone). Each note is checked to open with the limit event's own message. `tests/unit/ask/board-limits.test.ts` covers the matching, different-committee and different-answer notes on the request path with no reads. `tests/unit/money/cache.test.ts` checks that an unversioned or older row is a miss and is replaced, and that the current version is a hit. Live: once production has the rows, open `/s/QzybFoys35J4GZfOWKjGJw` in a fresh browser and count `/api/` requests, which should be zero. Then watch for refused boards in the logs and check that they show the note.

**What actually happened.**
