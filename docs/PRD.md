# Second Source: PRD and design

Dec 12, 2026 · @Tarik Moody

## Summary

Second Source is an investigation tool for money in politics: you start from one name, bill or company, and each tap grows a map of connections drawn from public records, with a purpose-built screen for whatever you tapped. It is an entry for the Application track of Burn The Chat, the OpenUI buildathon, and is meant to continue as a product afterward.

- **Pitch:** "Follow the money down a map, and test every lead before you believe it."
- **What makes it different:** every lead arrives with the checks that could disprove it, and each line on the map is one filed record or is marked as inferred.
- **Who it serves:** reporters, students, advocacy staff and company teams, from the same records with a different screen for each.
- **Built on:** OpenUI for the interface, a Vercel eve agent, the Latent Trace toolkit for method, and FEC, lobbying and Congress records.
- **Deadline:** entries close December 20, 2026. Voting closes December 21 and winners are announced December 22.
- **Name:** Second Source, chosen December 12, 2026. It replaces the earlier working name, Holds Up.

## People and jobs

Four kinds of people use the same records and the same engine; the person selected changes which components the model may use and what the outputs are.

| Person | Situation | Typical question | Screen they get | Leaves with |
| --- | --- | --- | --- | --- |
| Reporter | On deadline, needs a lead that survives an editor | "Anything odd in who is lobbying on the AI bill?" | Map plus leads, each with the checks that could kill it | A sourced memo and the downloaded map |
| Student | Learning how influence works, writing a class paper | "How does lobbying on a bill actually work?" | The same records with plain-language explainers and a fictional practice case | A cited report |
| Advocacy staffer | Small policy team preparing for meetings | "Who is on the other side, and who should we call?" | Target board and connection map | A call sheet and a one-pager |
| Company team | Government affairs, compliance or communications | "What would a reporter find about us?" | Self-audit of its own filings beside its peers | A risk report and filings to fix |

**What each person must never have to do**

- Search three government sites by hand.
- Guess whether a connection is on the record or inferred.
- Rebuild their work to share it.

**Who might pay** is an open question. The working assumption is that companies and advocacy groups pay per seat while reporters and students use it free or through a newsroom or campus plan.

## Product walkthrough

The product is one workspace: a map on the left that grows as you tap, and a side panel on the right where the model builds a screen for whatever is selected. There is no chat transcript.

**1. Start**

One box takes a question, a bill number, a name or a pasted paragraph. "Who started lobbying on AI bills this year?" produces a starting map and a results screen. A person switch (reporter, student, advocacy, company) sits beside the box.

**2. The map**

- Nodes are organizations, members of Congress, lobbyists, lobbying firms, committees, bills and leads.
- A solid line is one filed record and opens that record when tapped. A dashed line is inferred and opens the check that would confirm or kill it.
- Tapping a node asks the agent to go deeper from there; new branches stream in.
- Branches collapse by default past roughly 40 visible nodes so the map stays readable.
- Branches that failed their checks stay on the map, greyed, with the reason.

**3. The side panel**

The model composes the panel from the component library according to what the node is and who is asking. An organization gets its money and lobbying by quarter with a peer comparison; a lobbyist gets a career line of past government jobs; a bill gets a timeline with votes marked.

**4. Leads and checks**

A lead is a pattern the toolkit found, such as a first-time filer spending in the top tier or a donation close to a vote. Each lead lists the ordinary explanations to rule out. Tapping a check runs it, and the lead is marked "holds" or "dropped" with the evidence shown.

**5. Dials**

Date range, dollar threshold and what counts as a source of money (PAC, employees or both) are controls on the screen. Changing one re-fetches records without another model call.

**6. Watches**

Saying "watch AI lobbying over $100,000, weekly" returns a filled-in watch form to confirm. Watches feed the home screen: a short queue of new items since the last visit, each to chase, dismiss or pin.

**7. Presentation mode**

A 16:9 view for a wall screen or broadcast: large type, the map drawn one link at a time, a source line under every figure. It shows only links that passed their checks.

**8. Download**

The map exports as an image, a sourced memo, and data in the FollowTheMoney format. Role-specific outputs are a call sheet and one-pager (advocacy), a cited report (student) and a self-audit report (company).

**Language rule across the product:** screens describe records and timing. They never state motive or wrongdoing, and example data in demos uses invented names unless a real filing is being shown with its link.

## Requirements and acceptance criteria

Twenty-one requirements, grouped by the part of the product they belong to. None is marked optional.

**Asking and the map**

| # | Requirement | Done when |
| --- | --- | --- |
| R1 | Plain-language start | A question, bill number, name or pasted paragraph each produce a starting map and a screen with no chat transcript shown |
| R2 | Streaming map | Nodes and links appear while the agent is still working |
| R3 | Tap to go deeper | Tapping any node adds its connections and opens its screen in the side panel. The map branch and the panel come from two requests started together (decision 015) |
| R4 | Record-backed links | Every solid line opens the exact filing it rests on |
| R5 | Inferred links marked | Every inferred line is dashed and opens the check that would confirm it |
| R6 | Readable at size | Branches collapse past about 40 visible nodes and expand on tap |

**Screens**

| # | Requirement | Done when |
| --- | --- | --- |
| R7 | Screen fits the node | Organization, member, lobbyist, firm, committee, bill and lead each open a different composed screen |
| R8 | Screen fits the person | Switching person changes the components used and the outputs offered for the same records |
| R9 | Live dials | Changing date range, threshold or money source updates figures without a new model call |
| R10 | Three unlike screens | Three different questions asked back to back produce three visibly different layouts |

**Leads and checks**

| # | Requirement | Done when |
| --- | --- | --- |
| R11 | Leads from patterns | At least six toolkit patterns produce leads from live lobbying and FEC data |
| R12 | Checks run on tap | Each lead lists its disproving checks; tapping one runs it and shows the evidence |
| R13 | Holds or dropped | A lead ends as "holds" or "dropped", and dropped leads stay visible with the reason |
| R14 | No name-only merges | Two records are joined as one person or organization only on a shared identifier or a confirmed filing |

**Returning and sharing**

| # | Requirement | Done when |
| --- | --- | --- |
| R15 | Saved investigations | A signed-in user reopens a map days later in the state they left it |
| R16 | Watches | A spoken or typed watch returns a filled-in form; confirmed watches add items to the home queue |
| R17 | Daily queue | The home screen lists new items since the last visit, each to chase, dismiss or pin |
| R18 | Downloads | Image, sourced memo and FollowTheMoney data exports all work from any map |
| R19 | Presentation mode | A 16:9 view steps through a path link by link, shows only checked links, and reads clearly on a large screen |
| R20 | Practice case | The fictional Harbor Street case loads as a guided exercise for students |
| R21 | Web context | Any lead or link can be checked against prior coverage through Exa; web results carry a Web label, stay tentative, and never draw a solid line |

## Architecture and stack

A Next.js app on Vercel renders the map and the OpenUI side panel; an eve agent decides what to fetch and what screen to compose; TypeScript ports of the Latent Trace toolkit's lobbying screens run inside the app (decision 002); Neon stores investigations and a cache of records; Clerk handles sign-in and seats.

*(Architecture diagram, described in words.)* Browser (Next.js with the OpenUI renderer and the map canvas) calls the eve agent on Vercel. The agent calls typed tools: the record sources (FEC, lda.gov, Congress.gov, GovInfo), senate.gov vote files, Exa for web context, and the ported lobbying screens. Results are stored in Neon Postgres and exports in Vercel Blob. Clerk handles sign-in. The agent streams OpenUI Lang back to the browser, where the renderer draws components from the registered library.

| Layer | Choice | Role | Notes |
| --- | --- | --- | --- |
| Web app | Next.js on Vercel | Hosts the workspace, presentation mode and exports | eve mounts into a Next.js app |
| Generative interface | OpenUI: `@openuidev/react-lang` in the browser, `@openuidev/lang-core` on the server | Component library, generated system prompt, streaming renderer | Tool calls and variable bindings both switched on |
| OpenUI Autofix | On failure only | Repairs a reply the renderer reports as broken | OpenUI Gateway's repair API (`api.thesys.dev/v1/autofix`), formerly called OpenUI Cloud; $0.02 per repair; valid replies free (decision 004). Phase 0 check A11 confirms which key works |
| Map canvas | React Flow, registered as an OpenUI component | Draws nodes and links as the model streams them | Integration to prove in the first build session |
| Look and feel | shadcn/ui with Tailwind, in a brutalist style: near-black ground, bone borders, square corners, heavy display type, one coral accent | Base controls and layout under the custom components | OpenUI renders your own components, so the kit is yours |
| Agent | Vercel eve 1.x | Instructions, typed tools, skills, schedules, approvals, durable sessions | Toolkit skills go in `agent/skills/` as written |
| Models | Vercel AI Gateway | Model access for the agent | `anthropic/claude-sonnet-5.5` for first answers, `google/gemini-3.8-flash` for taps, both at `reasoning_effort: "low"` (decision 014) |
| Sign-in and seats | Clerk | Accounts, organizations for newsrooms and companies, the person setting |  |
| Database | Neon Postgres with Drizzle | Investigations, graph, leads, checks, watches, record cache | One branch per environment |
| Lobbying screens | TypeScript, in the app | The six lobbying hunts and the filing flattener, ported from the toolkit (Apache-2.0, marked as changed) | Parity-tested against the real Python's output on live filings (decision 002). FEC records come through the app's own OpenFEC tool |
| Congress connector | TypeScript eve tool | Bills, sponsors, committees, House votes | New code; the toolkit has no Congress fetcher |
| Scheduled work | eve schedules | Watches and the nightly lobbying sync | The lobbying service is rate-limited, so sync and cache |
| Files | Vercel Blob | Exported images, memos and data files |  |
| Quality | eve evals and tracing | Tests that the agent runs checks and cites records |  |
| Web context | Exa | Prior coverage, company background and news monitors | Adds what filings lack; results stay tentative and never draw a solid line |

**How a request flows**

1. The person asks or taps a node in the browser.
2. The eve agent picks tools: read the cache in Neon, call the Congress connector, or run the ported lobbying screens for leads.
3. The agent replies in OpenUI's language, using only the components allowed for that person.
4. The browser renders the stream: new nodes land on the map and the side panel builds.
5. Dials and taps that only need data re-fetch through OpenUI's built-in reads, without the model.
6. Pins, check results and watches are written to Neon through OpenUI's built-in writes.

**Decisions to make before building**

- Settled December 14, 2026: the six lobbying hunts are ported to TypeScript and there is no Python worker (decision 002).

**Web context through Exa**

Exa is a search service built for AI agents, with a search API, a page-reading API, recurring monitors and an MCP server that eve can connect to. It is part of the core build and adds context the filings lack: whether a connection has already been reported, what a company does, and what a member has said publicly.

- Web results are stored as tentative and drawn apart from filings. They can raise a lead or support a check; they never create a solid line.
- The "has this been reported?" check and the news side of a watch are the two best uses.
- Exa's free tier is $10 of credit a month, enough for testing.

## Data model

Thirteen tables in Neon, in three groups: who is working, what they have mapped, and the records underneath. The graph tables follow the toolkit's own node and link format so its exports work unchanged.

**Accounts and work**

| Table | Holds | Key fields |
| --- | --- | --- |
| `users` | One row per Clerk user | clerk\_id, person\_setting, org\_id |
| `orgs` | Newsroom, campus, nonprofit or company seats | clerk\_org\_id, plan |
| `investigations` | One saved map | owner, title, start\_question, person\_setting, updated\_at |
| `pins` | Leads and nodes a user kept | investigation\_id, node\_id or lead\_id, note |
| `watches` | Saved alerts | owner, subject, threshold\_usd, cadence, last\_run |
| `queue_items` | New items raised by watches | watch\_id, record\_ref, status (new, chased, dismissed, pinned) |

**The map**

| Table | Holds | Key fields |
| --- | --- | --- |
| `nodes` | People, organizations, positions, events, bills, committees | schema, name, identifiers (FEC id, bioguide id, lobbying registrant or client id), tier |
| `edges` | Typed links between nodes | source, target, relationship, tier, source\_ids, start\_date, end\_date, amount\_usd |
| `investigation_nodes` | Which nodes are on which map, and where | investigation\_id, node\_id, x, y, collapsed |
| `leads` | A pattern match awaiting checks | pattern\_id, subject\_node, evidence\_refs, status (open, holds, dropped) |
| `checks` | One disproving check on a lead | lead\_id, check\_id, result, evidence\_refs, run\_at |

**Records**

| Table | Holds | Key fields |
| --- | --- | --- |
| `source_records` | Cached filings and receipts as fetched | source (fec, lda, congress, govinfo), record\_id, url, fetched\_at, payload |
| `sync_runs` | Each scheduled fetch | source, query, started\_at, rows, status |

**Evidence tiers** come from the toolkit and are stored on every node and edge: ground truth (a primary record), corroborated, tentative, and lead. The interface draws ground truth as solid and the rest as dashed.

**Relationships used first:** donated to, lobbied for (firm and client), lobbied on (a bill), holds position, held position at, sits on (committee), sponsored, voted on.

## Data sources and keys

Collect access for four record sources and six platform services before the first build session. All four record sources are free.

**Public records**

| Source | What we take | Key | Environment name | Limits and notes |
| --- | --- | --- | --- | --- |
| FEC (OpenFEC) | Donations (Schedule A), committees, candidates | Free key from api.data.gov | `FEC_API_KEY` | The toolkit's FEC fetcher reads this name |
| Lobbying disclosures (lda.gov) | Registrations, quarterly reports, lobbyists' past government jobs, lobbyists' own donation reports | Free key from lda.gov | `LDA_API_KEY` | Works without a key at 15 requests a minute; 120 with one. Pages hold 25 results |
| Congress.gov v3 | Bills, sponsors, cosponsors, committees, subjects, House roll-call votes | Free key from the Congress.gov sign-up page | `CONGRESS_API_KEY` | House votes are beta and start in 2023. No Senate votes: `/v3/senate-vote` returns 404 (checked December 14, 2026) |
| GovInfo | Bill text by version, hearings, committee reports | The api.data.gov key works here | `GOVINFO_API_KEY` | Tested by the toolkit in September 2026 |
| Congress Press | Members' press releases, for statements beside money | None; bulk files on GitHub | none | About 670,000 releases, updated daily |
| Senate votes | Roll-call votes | None | none | senate.gov XML vote files (`legislative/LIS/roll_call_lists/vote_menu_119_2.xml` and each vote's file). Senators are joined on their LIS member ID through the congress-legislators dataset (decision 005) |
| Member profiles | Portrait, party, state, terms and bills for the member screen, from Congress.gov; committee assignments from the congress-legislators files on GitHub if Congress.gov lacks them | Same Congress.gov key; none for the GitHub files | CONGRESS\_API\_KEY | To confirm with the key: the portrait field, and whether committee assignments are returned per member |

**Platform**

| Service | Used for | What to collect |
| --- | --- | --- |
| Vercel | Hosting, eve agent, AI Gateway, Blob, schedules | Project, `AI_GATEWAY_API_KEY` or project sign-in |
| Clerk | Sign-in and organizations | Publishable key and secret key |
| Neon | Postgres | `DATABASE_URL` for development and production branches |
| OpenUI Autofix | Repair of a broken reply, on failure only | Thesys key; variable name confirmed in Phase 0 check A11 |
| GitHub | Public repo for the submission | Repository with the toolkit's license notice kept |
| Exa | Web search, page reading and news monitors | EXA\_API\_KEY (free tier: $10 of credit a month) |
| Monid | "Has this been reported?" news search (Exa through Monid) and reading an article for "Check against the filings" (TinyFish, then Firecrawl, through Monid); decision 023 | MONID\_API\_KEY, server only. Without it, news search falls back to EXA\_API\_KEY and articles cannot be checked |

**Two cautions**

- The lobbying service ignores filter names it does not recognize and returns everything, so only use the filters the toolkit has verified.
- The record sources can see the queries we send. Keep that in mind before running searches tied to a sensitive, unpublished story.

## Test scenarios

Three of the first four lobbying questions returned usable records on December 12; one request failed and needs a retry with a key. Eleven scenarios remain to run, including a live broadcast.

**Run today against the live lobbying service, without a key**

| Question | What came back | Result |
| --- | --- | --- |
| Which 2026 filings mention artificial intelligence? | 3,987 filings | Pass |
| Who registered to lobby on it for the first time this year? | 290 new registrations, with clients including Character.AI, Paramount Skydance, ASCAP, RadNet and Fanuc America | Pass |
| Do the filings show lobbyists' past government jobs? | Yes. In the first ten results, seven lobbyists listed past posts, including former House and Senate committee staff and one former member of Congress | Pass |
| Can we read lobbyists' own donation reports? | The request returned a server error | Retry with a key and verified filters |

**What the first run taught us**

- The same filing appears several times in results, once per lobbying activity, so results must be de-duplicated by filing ID.
- New registrations carry no dollar amounts; spending appears in the quarterly reports that follow.
- The search matches the phrase in the issue description, so a company list is still needed to catch AI firms that describe their work in other words.
- These calls went through a reader that summarizes long pages and saw only the first part of each result. Repeat them with direct calls before relying on the counts.

**Still to run**

| Person | Question | Passes if |
| --- | --- | --- |
| Reporter | Did any new AI lobbying clients or their PACs donate to members of the committee handling the bill? | Donations matched to named members, or a clear "none found" |
| Reporter | Find a connection already reported in the press | The pipeline reaches the same records unprompted |
| Reporter | Ask about a company with no lobbying or donations | The tool says "no records found" and draws no links |
| Student | How did this bill move, and who was involved? | A dated timeline with sponsors and committee |
| Student | What does a lobbying report contain? | One real filing broken into readable parts |
| Advocacy staffer | Who is lobbying on this bill? | Organizations with spend by quarter, labelled as "lobbied on", since filings rarely state a position |
| Advocacy staffer | Which committee members took the least from this set of companies? | A ranked list with the totals behind it |
| Company | What do our own filings and donations show? | A complete profile for one named company |
| Company | How does our lobbying spend compare with peers? | A peer group and a comparison that holds up |
| Company | Do our lobbyists' donation reports match what campaigns reported? | Matched and unmatched rows side by side |
| Broadcast team | A network such as CNN runs a 90-second live segment from a studio touch wall | See below |
| Reporter | Has this connection already been reported? | Prior coverage listed with outlet, date and link, marked as web results, or a clear "none found"; no web result becomes a solid line |

**The broadcast scenario**

A producer builds a map in the afternoon: a bill, its largest lobbying clients, and the former staffers now lobbying on it. On air, the anchor taps through that path on a wall screen while talking.

It passes if:

- The rehearsed path replays identically on air. Nothing new is generated live, so the map is locked and served from saved records.
- Each tap responds in under a second.
- Every figure on screen carries a source line, and only links that passed their checks are shown.
- Type and nodes read clearly at 1080p from across a studio.
- The segment still runs if a record source is down, because it uses the saved copy.
- A producer can step back one link without breaking the sequence.

This adds one feature to presentation mode: "lock for air", which freezes a map and its screens into a fixed sequence.

## Data rules from Phase 0

Each rule comes from a live check in `docs/SCENARIO-RESULTS.md` and was approved by Tarik on December 14, 2026. They apply to every screen, tool and test.

1. **"Could not check" is its own state.** A source error, timeout or rate limit (OpenFEC returned 422, 504 and 429 in Phase 0) shows "could not check" with the source's name and a retry. It never shows as "no records found" (rule 5).
2. **Counts come after cleaning.** Repeats are removed by `filing_uuid`, because lda.gov returns a filing once per matching activity and its `count` is not a count of filings. Amendments replace the reports they amend before any count, ranking or screen runs.
3. **Bills match by number and Congress.** Search the spellings ("S. 1367", "S.1367", the companion bill, the short title), then keep only filings whose text names the bill's own number, in a filing year that fits the bill's Congress. A title alone never draws a link: "NO FAKES" names four bills.
4. **Amounts say what they are.** A filing's amount covers every issue on it, so labels read "whole filing, all issues", and say income (an outside firm) or expenses (an in-house team). Subcontracts ("on behalf of", "OBO") stay out of a company's totals unless the person adds them (decision 012).
5. **Both sides of a donation are shown.** A PAC's report and the campaign's report are shown side by side, each labelled by who filed it, because they can disagree or one can be late.
6. **Appointed members are their own case.** A member with no FEC candidate ID shows "appointed; no campaign records", never $0.
7. **Company-to-PAC joins are confirmed by a person.** No source shares an ID between the two, so every join is a near match until confirmed, and rankings use only confirmed joins (decision 011). The near-match card shows the filings behind a suggestion (both filings agree, one filing, or name search only), and a person confirms every match (decision 016).
8. **Heavy sources are fetched ahead.** FEC data for the demo's committee and clients is fetched and cached ahead of time, as lobbying data already is. FEC queries run by two-year period, with at most 10 committee IDs per call.
9. **Repairs carry no records.** Autofix accepts at most 8,000 characters before the generation, so the repair call sends the question without the record cache. A repaired reply goes through the same record check as any other, because the repair can also fill in content.
10. **The streaming map expects forward references.** A tap reply can name new nodes before it defines them, so the map keeps the old version until each new node and link line is complete.

## Risks and open questions

The largest risk is a false connection shown as fact, so the matching rules and the checks are the part of the build that cannot be rushed.

| Risk | What goes wrong | How we handle it |
| --- | --- | --- |
| Wrong person or company matched | Two people with one name become one node and a link appears that is not real | Join only on a shared identifier or a confirmed filing; show near-matches as separate nodes with a "same?" check |
| A pattern read as an accusation | A screen implies motive from timing | Screens state records and dates only; every lead lists ordinary explanations first; dropped leads stay visible |
| Positions are not in the data | Lobbying filings name a bill but rarely say for or against | Label the link "lobbied on"; never infer a side |
| "Industry money" is undefined | FEC lists an employer, not an industry | Use a named company list the user can see and edit |
| Rate limits on lobbying data | Live calls are too slow for a growing map | Nightly sync into Neon; live calls only for what is missing |
| Toolkit is early and Python | Version 0.2.1, Linux untested, different language from the agent | Lobbying hunts ported to TypeScript and parity-tested against the Python (decision 002) |
| Model emits invalid interface code | A large map stalls mid-stream | Keep the component set small per person; send broken replies to OpenUI Autofix; cap nodes per response |
| Map becomes unreadable | Too many nodes | Collapse by default, expand on tap, path view for presentation |
| A source fails quietly | A timeout or rate limit reads as "no records found" and a real link goes missing | "Could not check" state, named source, retry (data rule 1) |
| PAC joined to the wrong company | A ranking states a false total about a named member | Rankings use confirmed joins only (decision 011) |
| Senate votes missing | Vote screens cover only the House | senate.gov vote files, joined through congress-legislators (decision 005) |
| It looks like a chat app | Loses the interface-fit score | No transcript anywhere; every answer replaces or extends the workspace |

**Open questions**

- [x] Name decided: Second Source.
- [x] Who pays: free during judging with daily caps; seats for companies and advocacy groups stated, not built (decisions 007, 010).
- [x] Demo lead: the reporter (decision 006).
- [x] No Python worker: the lobbying screens are ported to TypeScript (decision 002).
- [x] Which model: Sonnet 5.5 for first answers, Gemini 3.8 Flash for taps, low thinking (decisions 003, 014).
- [x] Senate votes: senate.gov vote files (decision 005).
- [x] Tell Latent Trace: yes, a note drafted in `docs/outreach/latent-trace-note.md` for Tarik to send.

## Hackathon submission

The entry goes in the Application track of [Burn The Chat](https://www.burnthechat.com/), where judges score usefulness, interface fit and polish from 1 to 5 each.

| Item | Detail |
| --- | --- |
| Track | Application: build something useful on OpenUI |
| Prize | 14-inch MacBook Pro M5 Max; the most upvoted build in any track also wins a PS5 Pro bundle |
| Entries close | December 20, 2026 |
| Voting closes | December 21, 2026 |
| Winners announced | December 22, 2026 |
| Must submit | Name, one-line description, track, repo or package link, a demo video of about one minute |
| Optional | A link people can try |
| Also required | A public post on X or LinkedIn tagging OpenUI; the video must show OpenUI running live |
| Edits | Allowed until December 20; a new repo link or demo needs a new post and review |

**How the entry answers each criterion**

| Criterion | The brief's words | Our answer |
| --- | --- | --- |
| Usefulness | "It solves a real problem for real people." | Answers "who is paying to influence this?" in minutes, with sources, for four kinds of people |
| Interface fit | "Each answer is the right screen for that moment." | The model composes a different screen for each node and each person; a watch arrives as a filled-in form |
| Polish | "It feels finished." | One workspace, streaming map, presentation mode fit for a wall screen |

**The one-minute demo, on AI lobbying**

1. Ask: "Who started lobbying on AI bills this year?" The map and a results screen stream in.
2. Tap a client. Its branch grows and the side panel shows spend beside peers.
3. Tap a lead, then a check. One lead drops and one holds.
4. Switch person. The same records become a student explainer, a call sheet, a company self-audit.
5. Say a watch and confirm the filled-in form.
6. Open presentation mode and step through the path on a full screen.

## Sources

- [Burn The Chat](https://www.burnthechat.com/): tracks, prizes, judging, dates, submission rules
- [OpenUI](https://www.openui.com/) and [its repository](https://github.com/thesysdev/openui)
- [Vercel eve](https://vercel.com/eve) and [the eve repository](https://github.com/vercel/eve)
- [OpenUI Cloud on Vercel Connect](https://vercel.com/connect/openui) (not yet checked against the Autofix API)
- [Latent Trace toolkit](https://github.com/latentrace/toolkit) and [follow-the-money](https://github.com/latentrace/follow-the-money), read from a clone on December 12, 2026
- [Lobbying disclosure service](https://lda.gov/api/v1/), queried December 12, 2026
- [Congress.gov service repository](https://www.github.com/LibraryOfCongress/api.congress.gov)
