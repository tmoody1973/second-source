# 028. Member cards come from a bundled congress-legislators snapshot, and "what are they saying" is three Monid searches

**Decision.** The sponsor and co-sponsors on a bill card are buttons. Each opens a member card built from the bill's own Congress.gov record plus a dated copy of the public congress-legislators data, matched only on the bioguide id (Congress's own id for each member). A separate button, "What is Coons saying about this bill?", runs three web searches through Monid only when pressed: the member's own posts on X, their official website, and the news.

**Why this came up.** Tarik asked for clickable senators on the bill card. A member card needs committees, a website and the member's accounts, and none of that is in the bill record. Getting it wrong has a real cost. If the card picks a member by name, it can show the wrong person's committees. If it trusts any account that uses the member's name, it can show posts from a fan or parody account as the senator's own words. Either breaks the rule that names never merge on a name match alone.

**Options for the member data.**
1. *Read congress-legislators live on each open.* Always current, but it adds a network read of four files (about 2 MB) to a click that should feel instant, and the card fails whenever GitHub Pages is slow.
2. *Bundle a trimmed copy, dated, refreshed by a script.* Instant, and it never fails at read time. The cost: it goes stale when committees change, until someone runs `scripts/legislators-roster.mjs` again. The card prints the snapshot's date, so staleness is visible.
3. *Ask the model to describe the member.* Cheap to build, and it breaks rule 8 (no invented data) on the first mistake.

**Options for "what are they saying".**
1. *News only, through Exa.* One call, but it misses the member's own words.
2. *Their X posts, their official website and the news, three calls at once.* Monid's catalogue has an X search (Crawl4AI's `/x/search`, $0.00031 a call) that takes `from:<handle> since:<date>`, and Exa can be limited to one domain. Costs: three calls per press (about $0.0083), and X shows a logged-out visitor only an account's newest few hundred posts.
3. *A model summary of the member's stance.* Ruled out: it would state or imply a position (rule 4).

**What we chose and why.** Option 2 for both. Claude chose them inside the brief Tarik set (congress-legislators, join on bioguide id, Monid for web, no summary of stance). Committees mark the ones the bill was referred to, with the day, from the bill record's own referral codes. Posts count as the member's own only when both the post's author and its link name the handle congress-legislators lists, never a repost. A post is shown only when it names the bill's number or short title. The X and news searches ask for nothing older than the day the bill was introduced. The press costs one web charge (1 cent) against the guest's existing caps and is cached for six hours per member and bill.

**What we gave up.**
- *Freshness of committees and accounts.* The snapshot is from 2026-12-17. A member who changes committees shows the old ones until the script is run again.
- *Older posts.* For Senator Coons, the X search read 53 posts covering about two weeks, and none named S. 1367 or the NO FAKES Act. His 2025 posts about the bill are older than X lets a visitor see. The card says how many posts it read and over which days, and that older ones were not read. The official-website search is what finds his 2025 statements.
- *Members without an X account in the data.* 20 of 539 have none. Their cards say posts were not searched.
- *News that is about the bill but not the member.* The news search is not filtered to articles that quote the member. It is labelled as news, not as their words.

**How we'll know if this was right.** Open the cards for every sponsor and co-sponsor of S. 1367 and S. 2455. Check each committee list, website and account against the member's page on congress.gov and senate.gov or house.gov. Not one should differ, except where the snapshot date explains it. Press the button for five members and open every post shown. Each should be on the member's own account and name the bill.

**What actually happened.**
