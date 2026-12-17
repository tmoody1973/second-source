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
   - Testing: `LeadCard`, `CheckSteps`, `NearMatch`, entity picker
   - Layout and controls: `Panel`, `Section`, `Stack`, `PersonSwitch`
   - Server-written: `BillTimeline` and `MemberProfile`. The server places and fills them; the model never sees their data.
2. **Streamed OpenUI Lang.** The agent replies in OpenUI Lang, one statement per line. `lib/map/statements.ts` cuts the stream into complete statements as they arrive and sorts them into map and panel; `<Renderer isStreaming>` draws the usable prefix, so boxes appear one after another. Components read `useIsStreaming()` to avoid drawing half-built data.
3. **Server-filled data.** Names, dates, dollars and links come from the records, filled in by code after the model writes the screen. The model's typed values for those fields are dropped, and model-written panel statements that cite unknown records, wrong amounts or unlisted phone numbers are rejected.
4. **Tools through the ToolProvider.** Interactive components such as `CheckSteps` and `NearMatch` call typed tools (`run_check`, `resolve_near_match`) through OpenUI's tool-provider context. The agent has typed tools of its own: `search_lobbying`, `get_filing`, `get_bill`, `get_member`, `get_committee_money`, `get_links`, `run_hunts`, `get_lead` (`agent/tools/`).
5. **"Show the code".** The top bar opens a drawer with the OpenUI Lang the model just wrote, beside the screen it produced.
6. **Different people, different screens.** `PersonSwitch` ("Viewing as") changes which components and wording the model is allowed to use: Everyone (plain English, the default) or Reporter (official terms, leads and checks).

Pinned: `@openuidev/react-lang` 1.3.0, `@openuidev/lang-core` 1.3.0.

## How Monid is used

[Monid](https://monid.ai) is the one connection the app uses for anything from the open web. It is called server-side over Monid's HTTP API (`lib/web/monid.ts`, `POST /v1/run`); the key never reaches the browser.

| Where | What Monid runs |
|---|---|
| **Outside the filings** tab | Exa news and web search about the company, bill or person on screen |
| **Check against the filings** | Reads a news article (TinyFish or Firecrawl), pulls out its claims, and sets them next to the filed numbers |
| **"What is `<member>` saying about this bill?"** | Three searches at once: the member's posts on X (crawl4ai), their official website (Exa, limited to that domain), and news (Exa) |

Every Monid result is labelled **web result · not a filing**, dated, linked, and footed with **via Monid** and the cost Monid reported. Nothing runs until a button is pressed, and each press goes through the same spend caps as everything else. Web results can raise a lead or support a check. They can never become a solid line.

## Product rules the code enforces

1. A solid line is one filed record; anything inferred is dashed until its checks pass.
2. Web results never become solid lines.
3. Names never merge on a name match alone; only a shared identifier merges records (members join on their Bioguide ID).
4. Records and dates only. The screens say "lobbied on", never for or against, and never state motive.
5. No result is a result: when a source returns nothing, it says "no records found" and draws nothing.
6. Every lead opens with what could rule it out and ends as "holds" or "dropped"; dropped stays visible.
7. Nothing is generated live in presentation mode once a storyboard is locked.
8. No invented data in the app.

The reasoning behind the big calls is in [`docs/decisions/`](docs/decisions/) (001 to 028), written in plain English.

## Honest limits

- A lobbying form reports one dollar figure for *all* issues in a quarter. The app never attributes it to a bill.
- LD-2 forms are filed by the outside firm (or by an organization lobbying for itself); the client files nothing. The app words every sentence that way.
- X search through Monid returns only an account's recent posts, so it often finds nothing about a given bill; the member's website usually carries the older statements.
- Member and committee data is a dated snapshot of congress-legislators.
- First load of a bill with a cold cache reads every filing that names it and can take 20 to 30 seconds.

## Run it

Needs Node 20+ and API keys.

```bash
git clone https://github.com/tmoody1973/second-source.git
cd second-source
npm install
cp .env.example .env.local        # fill in the keys below
npm run build && npx eve build    # the app, then its agent
npm start
```

<!-- VERIFY BEFORE PUBLISHING: this build-and-start path was exercised during development (with EVE_NEXT_PRODUCTION_PORT set when running two copies). `npm run dev` exists in package.json but was not run for this README. Database migrations (drizzle) must be applied to your Neon database; add the exact command once confirmed. -->

| Variable | What it is for |
|---|---|
| `LDA_API_KEY`, `FEC_API_KEY`, `CONGRESS_API_KEY`, `GOVINFO_API_KEY` | Record sources (free keys) |
| `MONID_API_KEY`, `EXA_API_KEY` | Web context through Monid |
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway, for the model |
| `DATABASE_URL` | Neon Postgres |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Sign-in (guests can try without it) |
| `EVE_INTERNAL_TOKEN` | Protects the agent's endpoints |
| `WEB_RESULT_SECRET` | Signs web-result ids; without it the article check is off |
| `PRESENTER_KEY` | Optional, 32+ characters: lifts the per-network cap for a presenter at `/presenter` |
| `THESYS_API_KEY` | Optional |

Checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run e2e`.

## Stack

Next.js 16.5.1 · React 19 · TypeScript · Tailwind · OpenUI (`@openuidev/react-lang`) · React Flow (`@xyflow/react`) · Vercel eve agent (1.11.0) · Vercel AI Gateway · Neon Postgres with Drizzle · Clerk · Monid (Exa, TinyFish, Firecrawl, crawl4ai) · Vitest and Playwright.

## Credit and licence

The investigation method and the lobbying screens come from the [Latent Trace toolkit](https://github.com/latentrace/toolkit). Its code is Apache-2.0 and its documentation is CC BY 4.0. Ported files keep the upstream notice; see [`NOTICE`](NOTICE). Second Source does not use the Latent Trace mark. The in-app credit is on the About screen.

Member data: [unitedstates/congress-legislators](https://github.com/unitedstates/congress-legislators) (CC0).

Licensed under the Apache License 2.0; see [`LICENSE`](LICENSE).
