# 050. The server adds back a dropped lead the model left out of the panel

**Decision.** When the model writes a panel and leaves out a lead whose checks have already dropped it, the server adds that lead's card to the panel itself, marked dropped. Open leads the model leaves out stay its choice.

**Why this came up.** The rules review of 2026-12-18 (I7). Rule 6 says a dropped lead stays visible as dropped. The model sometimes leaves out the leads that failed, so a person never saw what was ruled out, which makes the remaining leads look stronger than they are.

**Options.**
1. *Add back dropped leads only (chosen).* Cost: a panel can grow by a few cards.
2. *Add back every lead the hunts raised, open ones too.* Cost: long panels, and it takes the choice of what to lead with away from the model.
3. *Reject a panel that leaves out a dropped lead.* Cost: the person gets an error instead of an answer.

**What we chose and why.** Claude chose option 1: it is what rule 6 requires and no more. Tarik has the final say.

**What we gave up.** An open lead the model left out still does not appear in that panel. It is not lost: it stays on file and appears when the lead is opened.

**How we'll know if this was right.**
- `tests/unit/leads/missing-dropped.test.ts`: a dropped lead the panel left out is added once, as dropped.
- Every saved panel with a dropped lead shows it.

**What actually happened.**
