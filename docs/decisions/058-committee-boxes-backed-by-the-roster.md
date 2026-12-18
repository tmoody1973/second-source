# 058. A Senate committee box on the map is allowed only when the Senate roster names it, and takes its name from the roster

**Decision.** A map box for a congressional committee (id `committee:SSBK`) is kept only when the bundled members list (the congress-legislators snapshot, dated in the app) holds that committee's code and it is a full Senate committee. The box is drawn under the roster's name, never the model's. Any other committee id (wrong shape, unknown code, empty, House, joint, sub-committee) is dropped as before.

**Why this came up.** Decision 049 dropped every committee box because the app had no record of committees. The committee board (Senate Banking and its members) needs that box on the map. The stake: letting the model draw a committee box with its own name would bring back the invented-name problem 049 fixed (rule 8).

**Options.**
1. *Keep dropping every committee box (today).* Cost: the board has no box to open from.
2. *Keep a committee box only when the Senate roster names its code (chosen).* Cost: only Senate committees on the roster can be drawn.
3. *Trust the model's box and check it against Congress.gov.* Cost: a live call per box, a second source to keep working, and a name-matching step the roster already makes unnecessary.

**What we chose and why.** Option 2. Claude chose it as controller; Tarik may veto. The roster is already bundled, holds each committee's code and official name, and needs no network call, so the check is the same kind as the one a member box already gets.

**What we gave up.** Only committees on the Senate roster can be drawn. House committees, joint committees and sub-committees stay dropped. The roster is a dated snapshot, so a committee created after that date is dropped until the snapshot is refreshed.

**How we'll know if this was right.** `tests/unit/map/backing.test.ts` and `tests/unit/map/check-stream-backing.test.ts`: `committee:SSBK` is kept under the roster's name, a model's label is ignored, and unknown, House, joint and sub-committee ids are dropped. No saved box name for a committee differs from the roster's.

**What actually happened.**
