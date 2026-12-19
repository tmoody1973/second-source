# 044. The daily caps limit what a call spends, not just how many calls start

**Decision.** A first answer is charged its whole possible cost before it starts: a reserve of $1, the session cap the owner set (`SESSION_CAP` in `lib/limits/config.ts`). When it ends, the reserve is settled down to what it really cost, as AI Gateway (the service the app sends every model call through) reported it, step by step. If a session runs past its reserve, each extra amount is checked against every cap while the session runs, and the session is stopped the moment a cap would be crossed. Panels and taps work the same way at their own sizes, reading the cost from the usage note the Gateway adds to the end of the reply.

Three rules sit beside the reserve:

- **One answer at a time per guest.** A guest's second request to `/api/ask` while the first is still running is told "One answer at a time" and charged nothing. The "lock" is a row in the existing spending table (`spend_daily`, key `lease:ask:guest:<id>`) that runs out on its own after 330 seconds, so a crashed request cannot hold it. A new request waits up to 3 seconds for the old one to end, because the browser drops a panel a moment before it asks for the next one.
- **Leaving is not refunded.** A call is refunded only when the Gateway refused it (no money left, a bad key) or the server failed before the first word. A person who closes the tab, or a model that already wrote something, is charged. Before this, starting and cancelling in a loop cost the person nothing.
- **The presenter has their own budget.** The browser that holds the presenter cookie is charged on its own row, `presenter:*` ($10 a day, `PRESENTER_DAILY_CENTS`), instead of the network, the shared guest ceiling and the web row. Guests who use those up never lock out a demo.

**Why this came up.** The security review of 2026-12-18 (C1, I1, I3). A first answer was charged 25 cents while it could spend up to $1, so the caps counted starts, not spend: a burst of first answers from one guest or one network could spend four times the network's cap before any check saw it. At stake: real money on the Gateway account, and a public demo that a stranger, or a room full of guests on one wifi, could lock out.

**Options.**
1. *Reserve the session's maximum, settle to the real cost, and stop a session that would cross a cap (chosen).* Cost: while a first answer runs, $1 of the day's budget is held, so a network fits 5 answers at once instead of 20; a guest's total looks briefly higher than it will end.
2. *Keep charging the estimate and add the difference at the end.* Cost: this is what we had; it never stops a session mid-way, and parallel requests are all admitted before any of their real cost is counted.
3. *Lower the session cap to the estimate.* Cost: changes the owner's number, and long answers would be cut off.

For the lock: a new table with a proper timestamp column (cost: a database change, which this fix wave was told to avoid) or a row in the existing spending table with the expiry stored as a number (chosen; cost: the expiry is stored in seconds in a 32-bit column, which runs out in 2038, and the row shows up next to real spending rows).

**What we chose and why.** Claude chose option 1 and the spending-table lock, under Tarik's rulings for this fix wave ("caps limit what is spent, not just started", "one open request per guest", "no refund when the person aborts", a presenter row of its own). It needs no migration and keeps every check in the one atomic database update that already enforced the caps. Tarik has the final say.

**What we gave up.**
- *Room for parallel answers.* Each running first answer holds $1 until it ends.
- *A tidy spending table.* Lock rows (`lease:*`) and the bill card's Try-again rows (`lease:again:*`) live beside spending rows.
- *A small overrun.* A step that is already spent when a cap would be crossed is recorded honestly, so a row can end a few cents past its cap; nothing new starts after it.
- *A sure cost for panels and taps.* The Gateway's usage note is asked for, but the field that carries the cost is not named in its docs for this kind of call. When no cost arrives, the call keeps its estimate (4 cents for a panel, 1 for a tap). First answers use the cost the Gateway reports per step through eve, which is documented.

**How we'll know if this was right.**
- `tests/unit/api/spend-abuse.test.ts`: six simultaneous first answers from one guest run one and refuse five; nine from one network admit five and record no more than the cap; a session that would spend past a full network is stopped; a start-then-cancel loop of taps is stopped by the daily reply cap; the presenter gets an answer with every shared row full.
- `tests/unit/limits/meter.test.ts` and `tests/unit/limits/spend.test.ts`: reserve, top-up, settle and the presenter row.
- On the dev database, one live first answer leaves `spend_daily` at its real cost, not at $1 and not at 25 cents.

**What actually happened.**
