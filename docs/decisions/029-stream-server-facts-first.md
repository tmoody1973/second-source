# 029. A bill question shows the bill's own record first, while the model is still working

**Decision.** When someone asks about a bill, the app sends the bill's Congress.gov facts to the screen as soon as it has read them: title, sponsor, co-sponsors, where the bill is in the process, and the official summary. It sends them in the same answer stream, before the model has written anything. A "counting the filings" placeholder stands where the lobbying bars go. The counted card replaces it when every filing has been read. The model's text can no longer state a count or a dollar figure.

**Why this came up.** This is an OpenUI hackathon, and the judges should see the interface build itself. But nothing appeared until the lookups and the model were done. On a production build, the first useful thing on screen for "Who lobbied on the NO FAKES Act (S. 1367)?" came at 18.1 s (the first map box). The bill card came at 20.1 s. For 18 seconds the screen said only "working". At the same time, the model wrote "114 filings ... the 40 newest" in a text block, while the bars on the same screen counted 235.

**Options.**
1. *Wait for everything, but show a better loading state.* No new risk, but nothing real reaches the screen any sooner, and the screen would still be mostly a spinner.
2. *Send the parts the server writes from records as soon as each is ready, as statements in the same stream, marked as the app's.* The bill record takes about 2 s to read; the model takes about 16 s to start drawing. Costs: the panel's heading starts as the question and then changes to the model's title. The server also needs its own panel head, which is a statement (one named line of the interface code) that the model's own head replaces. Every place that reads the stream has to tell the app's statements from the model's.
3. *Also put the bill's box on the map early.* The map would show something at 2 s too. But the box would sit alone, with no filings linked to it yet. That could read as a result before any filing has been checked, against rule 5 ("no result is a result").

**What we chose and why.** Option 2, without the early map box from option 3. Claude chose it within the brief, which asked for exactly this order. The card goes out in two steps (`lib/ask/card-stream.ts`). Each step is a statement under the same name, `bill_card`, because OpenUI draws the last statement under a name. The count's wait for a first answer went from 8 s to 60 s. If the answer ends before the count, the card says the filings are still being counted. The working list and the new one-line status say "Looking up S. 1367" and "Counting the filings that name S. 1367" only while those reads are actually running. In a text block the model writes, any sentence with a count or a dollar figure is replaced by the server's own line about what was read (`lib/ask/prose-counts.ts`).

**What we gave up.**
- *A steady heading.* The panel opens with the question as its title, then takes the model's title when the model writes its panel (in the measured run, "?" was dropped and the wording stayed the same).
- *Model prose with numbers.* A sentence such as "Most of the 41 filings name the bill in Q2" is now dropped whole, even when its number was right. The model's words carry no numbers; the server's line does.
- *Some speed on the count in the tap panel.* Not changed: a tapped bill still waits 8 s for its count.
- *A placeholder that can last.* On a cold cache the count of S. 1367 takes about 23 s, so the placeholder shows for most of the answer.

**How we'll know if this was right.** On a production build, the bill card should be on screen within 3 s of asking any bill question that names a bill number, on a warm or a cold cache. The first map box should come no later than before. No text block should ever show a number that is not a year, a date, a quarter, a Congress or a bill number. A judge watching the demo should be able to say what the screen was doing at any moment from the status line alone.

**What actually happened.**
