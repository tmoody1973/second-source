# 030. A shared link replays a saved copy of what was on screen; it never runs the question again

**Decision.** Pressing Share saves a frozen copy of the investigation, exactly as the server sent it to the screen, under a random link. Opening the link draws that copy again. It does not ask the model, lda.gov, Congress.gov or Monid anything. The same saved record lets the owner reload the page without losing their work.

**Why this came up.** A judge, a reporter or the owner needs to paste a link to a finding and have it open the way it looked. Before this, nothing was kept in a form the screen could be rebuilt from: a reload lost the map and the panel, and there was no link to send. Getting it wrong had real costs. A link that ran the question again would cost money on every open. It could also show different boxes from the ones the sender saw, and it would break rule 7 (nothing is generated live once a storyboard is locked).

**Options.**
1. *Save the question only, and run it again when the link is opened.* Cheapest to build. But every open costs a first answer (about $0.25), results drift as new filings arrive, and it breaks rule 7.
2. *Save what the server sent to the screen, and copy it into the link (chosen).* Each request's outgoing events (the interface statements after the record check, the app's own cards, and notices such as "no records found") are written once as the request ends. A share copies them. Cost: two new tables and a migration, and the stored copies grow with use. A copy is capped at 1 MB.
3. *Save only the record ids, and rebuild the screens from the record cache on open.* Small to store. But the screens would change whenever the code that writes them changes, so a link opened next month might not match what was sent.

**What we chose and why.** Option 2. Claude proposed it in Task 30a and built it in this wave as the brief asked; Tarik has the final say. It is the only option that shows exactly what the sender saw. It also costs nothing to open. The server saves its own stream, so nothing the browser sends can change what a link shows, and the model's raw reply is never saved. The browser rebuilds the screen with the same code the live workspace uses (`lib/share/replay.ts` runs the saved events through the workspace's own state code). The link id is 128 random bits, so links cannot be guessed or counted up.

**What we gave up.**
- *Fresh filings.* A saved link never picks up newer filings. It says the date it was saved ("Saved Dec 17, 2026"). To see newer filings, someone has to ask the question again.
- *Tools in the copy.* On a link, the person checks, near-match answers and web lookups do not run. Their buttons say the page is a saved copy.
- *Panels nobody opened.* A link holds only the panels the sender actually opened. Picking another box says the link has no panel for it.
- *Storage.* Every request now writes one database row. Each share copies those rows. Nothing deletes old logs yet.
- *A free share.* Making a link counts as one reply against the guest's and the network's daily caps. A guest who has used up today's answers also cannot share until midnight Eastern.

**How we'll know if this was right.** A link opened a week later, in a browser with no cookies, shows the same boxes, figures and panel as the sender's screen. Opening it makes no request to the model, lda.gov, Congress.gov or Monid (the browser's network log and the Gateway's cost log both show nothing). A reload in the middle of an investigation brings back the map and the last panel. No complaint says a link showed something the sender did not see.

**What actually happened.**
