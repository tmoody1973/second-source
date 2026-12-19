# 046. A guest's "these are the same" answer holds on their own map only

**Decision.** When a guest answers a near match ("these two names are the same organization"), the answer is saved for that investigation and shown on that map, and nothing else. The server no longer writes an app-wide "same as" link from a guest's answer, whatever the request asks for. The request's `displayOnly` field is still accepted, so the page needs no change, but the server treats every guest answer as display-only.

**Why this came up.** The security review of 2026-12-18 (M2). Any guest could write a permanent, app-wide "same as" link between two boxes on their own map, citing any well-formed filing number, which the server never read or checked against the two names. Nothing reads those links today, so it was not yet a live problem. But the first feature that does would merge names on one stranger's say-so, which breaks rule 3 (names never merge on a name match alone; two records become one only on a shared identifier).

**Options.**
1. *Every guest answer is display-only (chosen).* Cost: one line of code; an app-wide link can only come from a future owner path.
2. *Keep the app-wide link, but check that the cited filing names both records by a shared identifier.* Cost: a new check that reads the filing on every confirm, and more ways to get it wrong.
3. *Leave it until something reads the links.* Cost: the bad links pile up in the meantime and cannot be told apart from good ones later.

**What we chose and why.** Claude chose option 1, the smaller of the two changes Tarik's ruling allowed ("require owner path or mark per-investigation only; choose the smaller change"). Tarik has the final say.

**What we gave up.** Shared learning across maps: one person confirming a pair no longer helps the next person who sees the same two names. When signed-in owners arrive, an owner path can write the app-wide link with a checked filing behind it.

**How we'll know if this was right.**
- `tests/unit/api/tools.test.ts`: a guest's confirm, even one that asks for app-wide, saves the answer for the investigation and writes no "same as" link.
- No "same as" rows are added to the `edges` table by guest traffic.

**What actually happened.**
