# 043. A shared link's preview picture is drawn from its own saved map, at request time

**Decision.** When a link to a saved investigation (`/s/<id>`) is pasted into a chat or a post, the preview picture (the Open Graph image, and the same picture for the X card) is drawn for that link: its question, the bill and its title when the answer has one, the day it was saved, and the saved map itself, with each box under its own name and each line solid or dashed as it is on screen. Under the map, one line counts what is drawn: "10 boxes · 6 solid lines, each one filed record". A map with nothing on it says "No boxes were drawn on this saved map", not "No records found": an answer that was cut short also saves an empty map (the saved H.R. 4346 link in the dev database is one).

It is drawn by `app/s/[id]/preview.png/route.tsx` from the saved events alone, through the same replay and box placement the screen uses (`lib/share/preview.ts`). Nothing is saved twice and no database change is needed. It is kept for 5 minutes, so a deleted link stops showing its map soon after. Before this, every link showed the same generic card (`public/og-share.png`).

The fonts are Archivo Black and Space Mono, the app's own, kept as files in `assets/fonts` under the SIL Open Font Licence, with the licences beside them.

**Why this came up.** Task 30b, item 8. At stake: a preview that shows a map that is not this investigation's, or sample names, would break rule 8 (no invented data); a preview that shows nothing specific does not say what the link is.

**Options.**
1. *Draw the picture when it is asked for, from the saved events (chosen).* Cost: each first fetch reads the database and draws the picture (a fraction of a second); a very tall map shows only its top rows.
2. *Draw the picture once when the link is made and store it.* Cost: a database change (a migration) and image storage, which the brief said to avoid unless truly needed.
3. *Keep the generic card and put the question in the title only.* Cost: every link looks the same in a feed.

**What we chose and why.** Claude chose option 1. It needs no migration, and it reuses the screen's own layout, so the picture cannot draw a box the map does not. Tarik has the final say.

**What we gave up.**
- *The whole of a tall map.* The picture is sized so names can be read; a map taller than the frame shows its top rows, as the screen opens on them.
- *Figures on the boxes.* Box names only, so the picture stays readable at 1200 by 630.
- *A year of caching.* Previews are kept 5 minutes, so a busy link draws its picture again more often.

**How we'll know if this was right.**
- `tests/unit/share/preview.test.ts`: every saved box with its own name, each line solid or dashed, and a map with nothing on it says no boxes were drawn.
- On a production build, `/s/<id>` carries og:image and twitter:image pointing at `/s/<id>/preview.png`, 1200 by 630, with alt text naming the question, and the picture shows that link's map.
- A pasted link in a chat shows the investigation's own question and map.

**What actually happened.**
