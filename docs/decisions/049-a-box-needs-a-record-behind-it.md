# 049. A box on the map needs a record behind it, and takes that record's name

**Decision.** A box the model draws is kept only when a record on file backs its id: a cached filing for a client, firm or lobbyist; the roster for a member of Congress; a cached receipt for an FEC committee. The box is drawn under the name that record gives, never the name the model typed. A box with no record behind it is dropped, with any line to it. A bill is named by its own number (and its Congress.gov title when cached). The model also can no longer set a box's state ("dropped" or "selected"), and counts it types into a box's second line are removed.

**Why this came up.** The rules review of 2026-12-18 (I8). A model could draw a box with a made-up id and any name, such as "Sen. Example Leadership PAC", and that name was saved app-wide and shown on every later map with the same id. That breaks rule 8 (no invented data) and rule 1 (what the map shows comes from filings).

**Options.**
1. *Check every new box against the records and use the record's name (chosen).* Cost: one small database read per new box per answer; a box for a congressional committee is always dropped, since Phase 1 has no record source for committees.
2. *Keep the model's box but mark it unverified.* Cost: the made-up name is still drawn and saved.
3. *Only stop saving the model's name.* Cost: the made-up box is still drawn for this answer.

**What we chose and why.** Claude chose option 1, as the review's fix required ("a dashed box needs a backing record id or it is dropped; a model-supplied name is never saved app-wide"). Tarik has the final say.

**What we gave up.**
- A box the model drew from a record the app has not cached yet is dropped. In practice the model draws from filings its own search just cached.
- When a client or firm has filed under more than one name, the box takes the name on one of its filings, not always the newest.
- A bill is not checked against Congress.gov when its record is not cached; its id carries its number, so the name cannot be invented.

**How we'll know if this was right.**
- `tests/unit/map/check-stream-backing.test.ts` and `tests/unit/map/backing.test.ts`.
- No box name on a saved map that does not appear in a filing or the roster.

Amended by 058 (2026-12-18): a Senate committee box is now backed by the Senate roster and takes its name. The "always dropped" cost in option 1 applies only to House, joint and sub-committees.

**What actually happened.**
