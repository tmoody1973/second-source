# 051. A member's posts are matched by handle, and every web result says when it was found and what was not reached

**Decision.** The "What is Coons saying about this bill?" search keeps matching a member's X posts by the handle that congress-legislators lists, through Crawl4AI's X search on Monid. It does not use the numeric X account id that the Task 28 brief named. Alongside this, every web result now shows four things: when it was found, the window of posts read, a plain "none found" or "could not check" line, and a small "via Monid" label. The broadcast screen shows none of the web buttons.

**Why this came up.** The Task 28 brief asked for posts from twitterdata.io's `/users/tweets`, matched on `twitter_id` (X's account number) against each post's `author.user_id`. The built feature uses Crawl4AI's `/x/search` and matches by handle (the @name). The Task 27 report listed this, and five smaller gaps, as unmet. Getting it wrong has two costs:
- A handle can change owners. A post from whoever holds the handle now could be shown as the member's words.
- An old search shown with only its time ("from 21:04 UTC") reads as today's search.

**Options for the identity match.**
1. *Switch to twitterdata.io and match on `twitter_id`.* This is the strongest identity check. But it means a new provider, new input and output shapes, a new cost and a new live check. The brief's own note says its free tier was never checked. It would also spend live Monid calls to verify.
2. *Keep Crawl4AI and match by handle, and say so on screen.* No new provider. Crawl4AI's reply has the handle as `author` and no account number: `monid inspect` on 2026-12-18 lists the row fields, and there is none. The cost: a handle that changed owners since the 2026-12-17 roster snapshot would not be caught.
3. *Keep Crawl4AI and also look up each handle's account number with a second call.* This catches a changed owner, but adds a call and a cost to every press, for a case the roster's date already narrows.

**What we chose and why.** Option 2, the caller's instruction for Task 28 ("match by account handle", "use crawl4ai via Monid"), written up by Claude. The handle comes only from congress-legislators, joined on the member's bioguide id. A post counts only when both its author and its link name that handle, and it is not a repost. The card now says, in one line: "Matched by handle: the search returns no X account number." The same change adds:
- **Recency.** A post counts only when its own date is on or after the day the bill was introduced. An undated post is left out. Before this, the search asked X for nothing older, but a post X returned anyway was not checked.
- **The window, said plainly.** The card says which days were read. When X stopped short of the bill's introduction, it says "X returned nothing older than <day>, so posts from <introduced> until <day> were not read."
- **None and could-not-check never mixed.** None found reads "No recent posts found about this bill." first, then the count. A search that did not answer says "Nothing is known yet: this is not the same as no posts" (or pages, or news).
- **Capture dates.** A saved search and a saved article reading show the day as well as the time, in Eastern time, so they agree with a shared link's "Saved" day. In UTC, a search saved in the evening reads as the next day. On a shared link, the article check also says "This is that saved reading, not a new one."
- **Broadcast.** The news search, Check against the filings and the member search draw nothing inside the large panel. That panel is read on air and has no buttons.
- **via Monid on each result,** beside "Web result", not only in the group's footer.

**What we gave up.**
- The account-number check the brief asked for. A handle that changes owners after the roster snapshot would pass.
- twitterdata.io was not tried. Whether it reaches older posts than Crawl4AI is still unknown.
- More words on the member card. The X group now carries up to five short notes.

**How we'll know if this was right.** Run `node scripts/legislators-roster.mjs` again and compare each sponsor's X handle with the 2026-12-17 snapshot. Any change means a handle moved, and option 3 is worth its cost. Also open five member searches and check that each shown post is on the member's own account and dated after the bill was introduced.

**What actually happened.**
