# 048. A read in progress proves it is alive, and a read that outlives its page is best-effort

**Decision.** When the app reads a source (lda.gov, Congress.gov), it marks the read as running and refreshes that mark every 10 seconds. A mark not refreshed for 45 seconds counts as dead, so the next request starts its own read instead of waiting. Several "Try again" presses at once share one read. A read that is still going when its page has already answered is handed to Next.js's `after()` (a way to ask the platform to keep the function alive for a little after the response), and is otherwise best-effort.

**Why this came up.** The quality review of 2026-12-18 (items 2 and 3). A read that crashed left its mark saying "running" for five minutes, and every other request for the same thing waited out those five minutes. And on Vercel, a read left running after a page answered could be frozen, leaving the mark behind it.

**Options.**
1. *A heartbeat in the existing mark, plus `after()` (chosen).* The refresh time is stored in a column the mark already has. Cost: no database change; a read that hangs inside one step still looks alive until the request's own time limit ends it.
2. *A new "last seen" column or a lock table.* Cost: a database migration.
3. *A shorter fixed wait.* Cost: a slow but healthy read (a big bill) would be started twice.

**What we chose and why.** Claude chose option 1: no migration, and the 45-second window is short enough that a dead read costs one wait, not five minutes. `after()` was checked against the Next.js documentation (the `after` reference and its background-work guide); outside a request it does nothing, so a read started from a script still works. Tarik has the final say.

**What we gave up.** A guarantee. `after()` asks the platform to wait; it is not a promise that the read finishes. A read cut off there leaves its mark, which then goes stale in 45 seconds.

**How we'll know if this was right.**
- `tests/unit/records/cache.test.ts`: a stale mark is treated as dead; a fresh one is waited on; simultaneous presses share one read.
- No reports of a bill card that "waits forever" after a failed source.

**What actually happened.**
