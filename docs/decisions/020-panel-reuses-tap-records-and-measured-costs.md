# 020: The tap's panel reuses the records already fetched, and the spend cap charges measured costs

Date: December 15, 2026

**Decision.** When someone taps a box, the side panel is written from the filings the app already holds for that investigation, in one model call with no tool calls. Separately, the spend cap charges each reply what it really costs, as measured on the first live run.

**Why this came up.** The first live run of the demo path (Task 20) measured two problems.
- The panel for a tapped box arrived about 110 seconds after the tap, roughly 100 seconds after its map branch. Decision 015's target was "within a few seconds". The panel request went through the agent, which fetched the filings again and re-ran the lead hunts (the code that looks for patterns worth checking) before it wrote anything: about 31 seconds of tool calls, a 17-second gap, then a 40-second writing step.
- The spend cap counts about a quarter of real spend. The cost table, set during Phase 0, charges 5 cents for a first answer and 1 cent for a panel. The AI Gateway's own cost figures for that run were about 25 cents and 4 cents. Decision 007's $25-a-day guest ceiling would really allow about $100 to $125 a day.

**Options (panel).**
- **A. Reuse the records the app already has.** The server builds the panel's context from the investigation's saved boxes and their filings, the way the tap route does, runs the hunts in code, and makes one model call. Expected to save about 48 seconds (the tool calls and the gap). The 40-second writing step remains, so the panel may still take 40 to 60 seconds unless it shows its parts as they arrive.
- **B. Decision 015's option C.** The app draws record-backed boxes itself before the model answers. Probably fastest, but it changes decision 001 and was never tested.
- **C. Leave it and document 110 seconds.** No work; every tap in the demo has a long wait.

**Options (cost table).**
- **A. Charge measured costs:** first answer 25 cents, panel 4 cents; tap 1 cent and repair 2 cents unchanged.
- **B. Keep the table and lower the ceiling** to about $6 so the real total lands near $25. Quicker, but every spend figure the app records stays wrong.

**What we chose and why.** Panel A and cost table A, chosen by Tarik on Claude's recommendation. Panel A keeps the records-first rule of decision 001 and removes the repeated research, the largest measured cost. Cost table A makes the $25 ceiling mean $25.

**What we gave up.** Panel A does not reach "a few seconds" on its own if the writing step stays at about 40 seconds. Cost table A lets guests run out sooner: the overall guest ceiling now covers about 100 first answers a day instead of about 500 by the old count.

**How we'll know if this was right.** On the next live run, the panel for a tapped box arrives at least 45 seconds sooner than the 110 seconds measured, with its record check passing, and the spend counter's cents for a run match the AI Gateway's cost figures within about 20 percent.

**What actually happened.**
