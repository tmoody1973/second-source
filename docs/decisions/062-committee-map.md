# 062. The committee board's map: which boxes and lines the server draws, and how they pass the same check as the model's

**Decision.** For the committee board, the server writes the map itself from records already read, with no model call (`committeeMapLines` in `lib/money/map.ts`). It draws:
- a box for the company's lobbying client record;
- a box for the PAC, only once a person has said yes to it;
- a box for the committee, backed by the roster (decision 058);
- a box for each member with at least one employee-gift row, or at least one PAC row that passes the record check.

The only lines are PAC to member, one per pair. Each line cites that pair's oldest Schedule B row (the PAC's own report of what it paid out). Every line goes through the same `checkStream` (the server step that reads map lines as they stream and keeps only the ones a record backs) and `checkLink` (its verdict on one line against its record) as the model's lines. To make that possible, `checkStream` takes one new optional input: the FEC check for a member box (`fec`). Without it, every FEC line is dropped.

**Why this came up.** Task 7 left several choices open, and each one could make the map say something the records do not:
- what to draw when a channel could not be read, or was read only in part;
- what to do when a pair has several filings;
- how many client records the company gets;
- where the recipient committee's name and the sponsor label go, when a map line has no slot for a label;
- how an app-drawn FEC line reaches the check, which until now had no way to receive the member's FEC ids;
- how the app's own boxes pass the box check (every new box needs a record behind it, decision 049).

**Options and choices, one per question.**

1. *A member whose channel could not be read.*
   - **Not drawn at all (chosen).** We do not draw the member when the employee channel could not be read, or when the PAC is shown and the PAC channel could not be read.
   - **A PAC report read only in part counts as unread (chosen, fix round 1).** When the PAC's own report stops at the page cap (the most pages one read asks for), the part not read may hold a member's row. With the PAC shown, a member with no row in the part read is not drawn, even with employee gifts. A member with a row in the part read keeps the line. A partly read employee channel changes nothing, because employee rows draw no line.
   - The alternative: draw the member from whatever channel was read. That costs rule 5. A member box with no PAC line, beside members that have one, reads as "no PAC gift" when the PAC's report was simply not read.
   - Cost of the choice: when the PAC's report fails, no member is drawn at all, even members with real employee gifts. When it is cut at the page cap, members with no row in the part read drop off the map too. The board still lists them, as "could not check" or "partial".

2. *Several Schedule B rows for one pair.*
   - **One line citing the oldest row, oldest by date and then by FEC row id (chosen).** The other rows are opened from the board's PAC cell for that member, which already lists every row with its filing image.
   - The alternative: one line per row. Lines for the same pair would sit on top of each other (`mapScene`, the function that lays the map out, keys a line by its two ends and its filing), and one pair would look like several connections.
   - Cost of the choice: a map line has no list of filings of its own (`mapLinkViewProps`, the list of facts a drawn line can carry, has no field for one). Tapping the line opens one filing, not all of them. A list on the line would mean changing the schema and the renderer, which is outside this task.

3. *The company box.*
   - **One box per distinct client id on the company's own forms (`lobbyistsNamed[].forms[].client`), under the client name as filed (chosen).**
   - The alternative: one "company" box under the company's label. That box would rest on no single record, and it would merge two client ids into one box on a name match (rule 3).
   - Cost of the choice: when lda.gov's forms could not be read, or no lobbyist is named, there is no company box. The map then shows the PAC and the members with nothing for the company.

4. *Recipient committee name and sponsor label.*
   - **On the member box's sublabel (chosen):** "Recipient committee: FRIENDS OF MARK WARNER". A committee the member sponsors gets "(committee sponsored by this member)", the board's own words. The committee name comes from FEC's committee record, matched by id, never from the row's free-text recipient name.
   - A member drawn only on employee rows says "Employee gifts on file".
   - The alternative: put the name on the line. Its only text slot (`amountLabel`, a free-text label for the line's amount) is cleared by the check, because dollars on the map come only from filings.
   - Cost of the choice: when a member has several recipient committees, the sublabel gets long.

5. *How an app-drawn FEC line reaches the check.*
   - **An optional `fec` input on `checkStream` (chosen).** It is given only on the app's own committee-map path, as `committeeMapChecks(money, pac)`. That input supplies the PAC's Schedule B rows from this read, plus, for each member box, that same member's roster FEC ids and their committees. It hands over the FEC check only when the person said yes to the PAC; otherwise every PAC line is dropped.
   - The alternative: check the lines only by calling `checkLink` directly. That skips the stream's checks on boxes and statements, so these lines would not pass the same path as the model's.
   - Cost of the choice: the record the check reads is the row from this same read. It is not a separately stored copy. The check still re-derives the member end by ids, but it does not re-fetch the row.

6. *How the app's own boxes pass the box check (fix round 1).*
   - **Backing from this same read (chosen).** `committeeMapChecks` also returns a `backing`, the box check's input that gives the name a record holds for an id, or nothing. It holds only what this read has: each client id with the name on the company's forms, the members and the committee from the roster, and the PAC under FEC's name for it only when the person said yes. Any other id gets nothing, and a box id is never joined to a record by name.
   - The alternative: the app's usual backing, which reads stored records. The PAC box needs a stored FEC committee record and the company box a stored lda.gov filing; committee-money reads store neither. Both boxes would be dropped, taking every PAC line with them.
   - Cost of the choice: the box check trusts this read, the same way the line check does (option 5). It does not look the record up again.

**What we chose and why.** The options marked chosen above. Decided by Claude as controller; Tarik can veto. Each one is the version where the map cannot show more than a filed record backs.

**What we gave up.**
- The company-to-PAC edge is never drawn. A viewer sees the PAC beside the company with nothing between them; the board's PAC question explains why.
- Members with only lobbyists' gifts, or only gifts through joint committees, are not drawn, though they appear on the board.
- There is no cap on member boxes here: a 24-seat committee can draw up to 27 boxes. The request path (Task 8) sets the node cap.
- Each pair's line shows one date (the cited row's), not the range.

**How we'll know if this was right.** `tests/unit/money/map.test.ts` runs on the recorded Banking data. Until a person says yes to the PAC, the map draws no PAC box and no PAC line. Ricketts and Rounds, who have PAC rows only, appear only after a person confirms the PAC. Every line passes `checkStream`, with and without this read's backing, with nothing dropped, and a forged line is dropped. A PAC report cut at the page cap hides a member with no row in the part read. On a live run, tap each line: it should open a Schedule B image whose recipient committee FEC files under that member's own candidate id.

**What actually happened.**
