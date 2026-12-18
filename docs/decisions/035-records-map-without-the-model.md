# 035. When the model cannot answer, the server draws a plain map from the records it already holds

**Decision.** If a first answer's model call fails (AI Gateway refuses it because credit or the key is gone, or the model errors) and the model drew nothing, the server draws the map itself from the lobbying forms the bill card already read: a box for each filer and client, newest pair first, up to the same number of boxes one answer may draw, a "hired" line from each pair's newest form, and the bill's own box with a "lobbied on" line from each drawn form that names it. The map's status line says "Drawn from the records alone, without the model" and how many filers and clients on the forms read were left off.

**Why this came up.** With the AI Gateway credit gone, the owner saw the bill card count its forms but the map said "Map · 0 nodes". The forms were on the server; only the model's drawing was missing. What was at stake: an empty map reads as "no records found", which is false (rule 5 says no result is a result; the reverse matters as much).

**Options.**
1. *Draw from the records with the statements the app already writes, through the same check as the model's (chosen).* The server writes the same MapNode and MapLink statements the model would, with nothing but ids, names, the form's reference and its date; the existing check (`checkStream`) decides each line's solidity against the filed record and copies the amount from the form, and the existing bill-box builder adds the bill. Cost: a plain map, with no choice of which organizations matter most; it simply takes the newest.
2. *Leave the map empty and point to the saved examples (the old behaviour).* Cost: the screen hides records the app holds and paid nothing for.
3. *Ask a cheaper model to draw it.* Cost: still a model call, which is exactly what failed, and model spend.

**What we chose and why.** Option 1. Claude chose it as the brief asked; Tarik has the final say. It adds no second way of drawing: every line passes the same record check, so a solid line is still one filed record (rule 1), amounts come only from the form, and a map the model already started is left as it is. The statements are marked as the app's, so the work log never counts them as the model's writing, and a shared link keeps the tag.

**What we gave up.**
- *Choice.* The newest pairs are drawn, not the ones a reader would pick; for H.R. 4346 that is a dozen boxes out of hundreds of filers and clients, and the line says how many were left off.
- *No narrative.* There is no model text in the panel, only the bill card and the "live answers are paused" notice with the saved examples.
- *Only bill questions.* It needs the bill card's count; a question with no bill still gets an empty map and the paused notice.

**How we'll know if this was right.** With an invalid AI Gateway key, asking "Who lobbied on H.R. 4346 of the 117th Congress?" shows boxes and solid lines that each open their form, the status line's tag, and the paused notice; no line is solid without its form. The tests in `tests/unit/api/ask-bill.test.ts` cover a refusal, a model error, a model map left alone, and no forms drawing nothing.

**What actually happened.**
