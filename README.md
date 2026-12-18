# Second Source

> Type a question about money and politics. Watch the interface build itself from public records, and open the government filing behind every line.

**Entry for [Burn The Chat](https://www.burnthechat.com) · Application track · Best Use of Monid**
Team: Tarik Moody · Live demo and video: added at submission


## What it is

Money in politics is public, but it lives on separate government websites that are hard to search and harder to connect. Second Source connects lobbying filings (lda.gov), bills and sponsors (Congress.gov), committees and members (congress-legislators), and news (Exa, through Monid) on one **map**, with a **side panel** that explains whatever you click.

There is no chat transcript anywhere in the product. A sentence goes in. A working map and a purpose-built panel come out.

**Try this first:** ask `Who lobbied on the NO FAKES Act (S. 1367)?`, click the bill, then click its sponsor. Or press **New to this? Show me how lobbying works** for a five-screen walkthrough on the same bill.

## Why it should score well

| Criterion | What to look at |
|---|---|
| **Usefulness** | A reporter can go from a question to the filing that backs a claim in a few clicks. Every solid line opens the exact government filing. "Check against the filings" reads a news article and sets its claims beside the filed numbers. Dials narrow by date and amount and always say what they left out. |
| **Interface fit** | The AI does not write paragraphs. It writes OpenUI Lang, and OpenUI draws a map, figures, a bill timeline, a member card and lead cards. The right interface is a map plus a panel, not a chat. |
| **UX polish** | Streaming build-in, keyboard-operable map and panel, a 480px panel that expands to a full dialog, plain-English wording by default, a one-click switch back to official wording, honest empty and error states, a "Working on it" view while an answer streams. |

## How OpenUI is used

The core idea: **the AI decides what the screen should be; the public records decide what it says.**

1. **A typed component library.** Components are declared with `defineComponent` and collected with `createLibrary` (`lib/openui/library.tsx`, `lib/map/schema.ts`, `lib/openui/prompt-library.ts`). The library generates the system prompt, so the model is told exactly what it may draw.
   - Map: `MapCanvas`, `MapNode`, `MapLink` (React Flow, registered as an OpenUI component)
   - Evidence: `StatTile`, `Ledger`, `Timeline`, `FilingCard`, `Bars`, `SourceChip`, `CareerLine`, `PeerComparison`, `MemberCard`, `NoRecords`, `CouldNotCheck`
   - Testing: `LeadCard`, `CheckSteps`, `VerdictChip`, `TierChip`, `NearMatch`, `EntityPicker`
   - Layout, controls and outputs: `Panel`, `Section`, `Stack`, `TextBlock`, `PersonSwitch`, `CallSheet`
   - Server-written: `BillTimeline`, `MemberProfile` and `CoverageList`. The server places and fills them; the model is never offered them.

   That is 29 registered components. [`docs/COMPONENTS.md`](docs/COMPONENTS.md) lists the full plan of 41 and marks each one built or planned.
2. **Streamed OpenUI Lang.** The agent replies in OpenUI Lang, one statement per line. `lib/map/statements.ts` cuts the stream into complete statements as they arrive and sorts them into map and panel; `<Renderer isStreaming>` draws the usable prefix, so boxes appear one after another. Components read `useIsStreaming()` to avoid drawing half-built data.
3. **Server-filled data.** Names, dates, dollars and links come from the records, filled in by code after the model writes the screen. A box is drawn only when a record backs its id, and under that record's name. Trust badges (`TierChip`, `VerdictChip`, a figure's tier) are the server's. Counts the model types into panel text and titles are removed. Model-written panel statements that cite unknown records, wrong amounts or unlisted phone numbers are rejected.
4. **Tools through the ToolProvider.** Interactive components such as `CheckSteps` and `NearMatch` call typed tools (`run_check`, `resolve_near_match`) through OpenUI's tool-provider context. The agent has typed tools of its own: `search_lobbying`, `get_filing`, `get_bill`, `get_member`, `get_committee_money`, `get_links`, `run_hunts`, `get_lead` (`agent/tools/`).
5. **"Show the code".** The top bar opens a drawer with the OpenUI Lang the model just wrote, beside the screen it produced.
6. **Different people, different screens.** `PersonSwitch` ("Viewing as") changes which components and wording the model is allowed to use: Everyone (plain English, the default), Reporter (official terms, leads and checks) or Broadcast (large type).

Pinned: `@openuidev/react-lang` 1.3.0, `@openuidev/lang-core` 1.3.0.

## How Monid is used

[Monid](https://monid.ai) is the one connection the app uses for anything from the open web. It is called server-side over Monid's HTTP API (`lib/web/monid.ts`, `POST /v1/run`); the key never reaches the browser.

| Where | What Monid runs |
|---|---|
| **Outside the filings** tab | Exa news and web search about the company, bill or person on screen |
| **Check against the filings** | Reads a news article (TinyFish or Firecrawl), pulls out its claims, and sets them next to the filed numbers |
| **"What is `<member>` saying about this bill?"** | Three searches at once: the member's posts on X (crawl4ai), their official website (Exa, limited to that domain), and news (Exa) |

Every Monid result is labelled **Web result** (a group of them, **Web results · not filings**), dated, linked, and footed with **via Monid** and the cost Monid reported. Nothing runs until a button is pressed, and each press goes through the same spend caps as everything else. Web results can raise a lead or support a check. They can never become a solid line.

## Product rules the code enforces

1. A solid line is one filed record; anything inferred is dashed until its checks pass.
2. Web results never become solid lines.
3. Names never merge on a name match alone; only a shared identifier merges records (members join on their Bioguide ID).
4. Records and dates only. The app's own wording says "lobbied on", never for or against, and never states motive; the test suite checks every lead and check sentence against a list of banned words. The model's panel prose is checked for figures and records, not read for tone.
5. No result is a result: when a source answers with nothing, the screen says "no records found" and draws nothing. When a source is busy, fails or is cut short, it says "could not check" and why.
6. Every lead opens with what could rule it out and ends as "holds" or "dropped". A dropped lead the model leaves out of the panel is added back by the server.
7. Nothing is generated live in presentation mode once a storyboard is locked. Phase 1 has no storyboard yet; a shared link (`/s/<id>`) replays its saved records and makes no model or source call.
8. No invented data in the app.

The reasoning behind the big calls is in [`docs/decisions/`](docs/decisions/), written in plain English.

## Honest limits

- A lobbying form reports one dollar figure for *all* issues in a quarter. The app never attributes it to a bill.
- LD-2 forms are filed by the outside firm (or by an organization lobbying for itself); the client files nothing. The app words every sentence that way.
- X search through Monid returns only an account's recent posts, so it often finds nothing about a given bill; the member's website usually carries the older statements.
- Member and committee data is a dated snapshot of congress-legislators.
- The first load of a bill with an empty cache reads every filing that names it, which takes noticeably longer than a cached one.
- There is no sign-in. Each browser is a guest, known by a random id in a cookie (`ss_guest`), with daily spend caps per guest and per network.

## Run it

Needs Node and a Neon Postgres database, plus the API keys below.

```bash
git clone https://github.com/tmoody1973/second-source.git
cd second-source
npm install
cp .env.example .env.local        # fill in the keys below
npx drizzle-kit migrate           # applies drizzle/*.sql to DATABASE_URL (drizzle.config.ts reads .env.local)
npx eve build                     # the agent first
npm run build                     # then the app
npm start
```

To run a second copy beside another on the same machine, set `EVE_NEXT_PRODUCTION_PORT` to a free port at build and run time.

| Variable | What it is for |
|---|---|
| `LDA_API_KEY`, `FEC_API_KEY`, `CONGRESS_API_KEY` | Record sources (free keys) |
| `MONID_API_KEY`, `EXA_API_KEY` | Web context through Monid |
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway, for the model |
| `DATABASE_URL` | Neon Postgres |
| `EVE_INTERNAL_TOKEN` | 32+ characters. Protects the agent's endpoints; without it no answer starts |
| `WEB_RESULT_SECRET` | 32+ characters. Signs web-result ids; without it the article check is off |
| `EVE_AGENT_ORIGIN` | Optional: where the agent runs. On Vercel the deployment's own URL is used; locally, the loopback origin |
| `SITE_URL` | Optional: the public address, accepted as this app's own origin |
| `PRESENTER_KEY` | Optional, 32+ characters: lifts the per-network cap for a presenter at `/presenter` |
| `THESYS_API_KEY` | Optional: repairs a reply whose OpenUI Lang does not parse |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | Optional: lets the app reach its agent on a protected Vercel preview |

Checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run e2e`.

## Stack

Next.js 16.5.1 · React 19 · TypeScript · Tailwind · OpenUI (`@openuidev/react-lang`) · React Flow (`@xyflow/react`) · Vercel eve agent (1.11.0) · Vercel AI Gateway · Neon Postgres with Drizzle · guest identity by cookie (no sign-in) · Monid (Exa, TinyFish, Firecrawl, crawl4ai) · Vitest and Playwright.

## Credit and licence

The investigation method and the lobbying screens come from the [Latent Trace toolkit](https://github.com/latentrace/toolkit). Its code is Apache-2.0 and its documentation is CC BY 4.0. Ported files keep the upstream notice; see [`NOTICE`](NOTICE). Second Source does not use the Latent Trace mark. The in-app credit is on the About screen.

Member data: [unitedstates/congress-legislators](https://github.com/unitedstates/congress-legislators) (CC0).

Licensed under the Apache License 2.0; see [`LICENSE`](LICENSE).
