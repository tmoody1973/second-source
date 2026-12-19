# 023: Web coverage and story checks go through Monid, and the comparison is code

Date: December 17, 2026

**Decision.** The panel gets an "Outside the filings" section. "Has this been reported?" searches the news with Exa, reached through Monid (one account and API that fronts many data services). Each news result gets "Check against the filings", which reads the article through Monid (TinyFish first, Firecrawl once if that fails) and compares its dollar figures and lobbyist names with the filings already held for that box, in plain code with no AI model.

**Why this came up.** A reporter's first question about a lead is whether someone has already written it. Phase 0 (scenario B5) showed the stories exist: two outlets reported Anthropic's $740,000 to Continental Strategy. The risk was letting web text leak into the record side of the product, where rule 2 says it may never become a solid line, a count or a lead status. A second risk was spending: every web call costs money and the guest ceiling has to cover it.

**Options.**
- **A. Exa directly, search only.** One vendor key we already have. No way to read an article, so no story check; the person compares by eye.
- **B. Monid for search and reading, with Exa direct as the fallback for search.** One key covers search (Exa), reading (TinyFish, free) and a second reader (Firecrawl, $0.001). Adds a middle layer that can fail or change; its runs took 7 to 15 seconds in testing, slower than its listed times.
- **C. Have a model read the article and summarise how it lines up with the filings.** Reads more kinds of claims. Puts untrusted web text into a model prompt, costs a model call per click, and a summary could state or imply more than the records show (rule 4).

**What we chose and why.** B, set in the task brief Tarik approved; Claude built it. The comparison is deterministic: a figure matches only when the exact amount equals one report, two or more reports each showing it, or a sum of reports worked out here with each amendment replacing the report it corrects. "$740 million" never matches $740,000, and a figure that is only close after rounding is not a match. A person matches only on their full name; a surname alone is never a match. Results say MATCHES, IN FILING or NOT IN THESE RECORDS, never true or false.

Two smaller calls: the browser never sends a web address to fetch. It sends back an id the server signed (an HMAC, a tamper-proof stamp made with a server secret) for a result it returned for that box, so nobody can point the server at an address of their choosing. And each web call counts one reply and 1 cent against the guest limits, which covers Monid's returned costs ($0.004 for a search, $0 or $0.001 for a read).

**What we gave up.** Claims that are not a dollar figure or a full name, such as a date or a bill named in prose, are not compared. A figure the filings could support through a combination we do not add up (say, two of six quarters) reads NOT IN THESE RECORDS. Searches are cached in the server's memory for six hours, so a second server instance repeats a search once. The search depends on Monid being up; when it is not, the panel says "Could not check" and falls back to Exa directly only if Monid's key is absent, not when Monid fails.

**How we'll know if this was right.** On the Anthropic case, a person can open a news result, press "Check against the filings", and see $740,000 marked MATCHES against six named reports, with no model call in the logs and under 10 cents spent for the whole session.

**What actually happened.**
