# Committee board: one committee's members against one company's money records

Dec 18, 2026 · Draft v2 for Tarik's approval (v1 was checked by a fresh reviewer against the code and corrected). Nothing here is built. Author: Claude. Decisions marked **(Tarik)** were his; everything else is Claude's call and can be changed.

## Intent and why

Tarik wants Second Source to tell this story from a thread he found: the members of the Senate Banking Committee, set against the money records that name Anthropic. The thread says 9 of 23 members who spoke at the Dec 3 hearing "received money from" Anthropic, with three kinds of money added into one total. Its author is unknown and it calls itself an unaudited draft.

Second Source can say what the thread cannot: every figure opens the filing behind it, the three kinds of money are never added, and the screen says what a record shows and nothing about why. It is also the best new demonstration for X (a reply to a podcaster who has argued about Anthropic's lobbying) and a third saved example on the home page, beside "Whose lobbying forms name Anthropic?" and "...Ravelry?".

The data layer exists and is reviewed: `committeeMoney` in `lib/money/committee-money.ts` (branch `phase-1-demo-slice`, `96394dc`), decisions 053 and 054. This design adds the way a person reaches it, the screens, the record checks the map needs, and the saved example.

## What the person sees

**Opening.** The saved example "Which Senate Banking members appear in Anthropic's money records?" replays saved records: no model call and no data fetch (rule 7). A live question that names a committee and a company reaches the same screens, with no model call either: the whole answer is written by the server from records, the way the bill card is. The server-written statements are OpenUI Lang drawn by the same `Renderer` as everything else.

**Step one, the PAC (rule 3, decision 016).** The company's PAC cannot be linked to the company by a name match. The screen first shows a near match: "ANTHROPIC PBC PAC (C00946111). FEC lists its connected organization as ANTHROPIC PBC", with yes and no buttons (the existing `NearMatch` component). Until the person answers, the PAC column says "Waiting for you to confirm the PAC" and the other two columns already show. The saved example carries the confirmation recorded when it was saved, labelled "confirmed by the person who saved this". The PAC id is checked against FEC's live record before it is used; it is not trusted from the live-check script.

**The map** (option B, **Tarik**). Drawn by the server:

- Boxes: the company (its lobbying client record), the PAC (FEC committee, once confirmed), the committee (backed by the congress-legislators roster, see Constraints), and each member with at least one filed record in the employee-gift or PAC channel (both linked by FEC ids). A member whose only rows are lobbyists' gifts (a name match) or who has none is not drawn; the board lists them. A member whose channel could not be read is not drawn and the board says "could not check" (rule 5).
- Solid lines: PAC to member, one line per PAC and member pair, backed by the PAC's own disbursement report (Schedule B). The line ends at the member box because the chain is by ids: Schedule B names the recipient committee id, FEC files that committee under the member's candidate id, and congress-legislators lists the same FEC id for the member. The line opens the list of those filing rows, each with its filing image (the same several-filings-behind-one-line pattern the app already has). A gift to a member's leadership PAC or to a joint committee FEC files under the candidate counts the same way.
- No line for employee gifts (hundreds of records are not one record), for lobbyists' gifts (recipient is only a name on the form), or for committee membership (the roster is a published list, not a filing). **Change from what Tarik was shown first:** lobbyists' gifts are in the board with a "name on form" tag, not dashed map lines.

**The board** (the panel for the committee box, open by default). A real table, one row per seat as the roster lists it:

| Column | Source | Says |
|---|---|---|
| Employee gifts | FEC Schedule A, giver's filed employer is the company | "Gifts from people who list Anthropic as employer", on the member's own committees; joint-committee transfers on a second line "via joint committee" with that committee's own name and id |
| PAC | The PAC's own Schedule B | "From the PAC, as the PAC filed it" |
| Lobbyists' gifts | LD-203 reports of lobbyists named on the company's lobbying forms, linked by lobbyist id | "Campaign gifts on or after the lobbyist was first named on the company's forms", tagged "name on form" because the recipient is matched by name |

Under the table, each a labelled block and never added to anything: shared joint committees (for example ONE TEAM SENATE MAJORITY, $487,392.55 in the last live run, belonging to no one member), memo lines, gifts dated before a lobbyist was first named, other LD-203 item types, and "how this was counted" (a `details` block): every employer spelling found with its count (`employersAsFiled`), near-match lobbying clients not counted, lobbyists' gifts matched only on last name (`near`, each shown for the person to decide), rows with no filing link (`unlinked`), lobbyists whose reports could not be read, gifts that matched no member of this committee, and the PAC cross-check as the receiving committees filed it. Every figure is a source chip opening its rows (`Ledger`). Default order is alphabetical with a sort button per column; the screen never ranks senators by dollars on its own. A plain-words version for the "Everyone" setting. The footer states the roster date ("24 seats as listed by congress-legislators on 2026-12-17; not a record of who spoke at any hearing") and "the three are never added".

**Tapping.** Committee and member boxes become tappable (today only client, registrant, lobbyist and bill boxes open a panel). The committee box opens the board with no model call. A member box opens the existing member panel (`MemberCard`), which runs the model as other panels do, under the same caps; in the saved example a replay shows only the panels that were saved.

**Wording (rule 4).** Never "received money from", "donated by Anthropic", "influence", or anything about the hearing or a vote.

## Goals, non-goals, anti-goals

- **Goals.** The story from filings; every cell opens its records; "no records found" and "could not check" are different and both visible; the saved example replays offline; keyboard use and 4.5:1 contrast.
- **Non-goals.** "Who spoke at the hearing" (no source exists; the board shows seats). The bills-by-senators grid (option C, built after this). The Hill's lobbyist list (separate project).
- **Anti-goals.** Any total across channels; any wording that reads as influence or motive; copying the thread's numbers; a default ranking that makes a senator look worse; a figure the person cannot open.

## Approaches considered

A, board only: not chosen. **B, board plus map: chosen by Tarik.** C, B plus a bills-by-senators grid: after B.

## What the code does not have today (found by the reviewer; all are in scope)

1. **A check for FEC records.** `lib/map/check-link.ts` fails closed on anything but lda.gov and allows only `hired`, `lobbied_on` and `lists_lobbyist`. Add a `donated_to` check for FEC Schedule B rows: the row exists, its recipient committee id belongs to the member's candidate id, and that id matches the roster. Add the FEC filing-image address to `lib/map/record-url.ts`. Decision document for both.
2. **Committee box backing.** Decision 049 drops every `committee:` box. Back it with the roster's committee code. New decision document and a test; member boxes keep their roster backing.
3. **Company-to-PAC near match with confirmation.** Decision 016's evidence grading does not exist yet; build the minimum: the PAC's registered connected organization and the company's own LD-203 `pacs` list, shown as evidence beside the yes and no buttons, never drawing a solid line between company and PAC.
4. **Tappable committee and member boxes** (`TYPED_NODE_ID` in `lib/ask/body.ts`) and a server-only board panel route that makes no model call.
5. **A server-written first answer for a committee and company question**, modelled on the bill-scope path in `lib/ask/run.ts` but with no model call.

## Spend and who may run it

A live board costs about 50 FEC and 100 lda.gov calls (the key allows 60 a minute and 1,000 an hour, decision 054). Guests may run it, counted against their daily reply limit, with a new small app-wide hourly limit on live boards (the number set by the builder in a decision document); beyond it the saved board is shown. A computed board is cached per (committee, company, day) in a new table, created on the dev database branch only until Tarik approves production.

## Companies

First build: the company comes from a small server-side list of companies whose inputs a person has confirmed (employer spellings, client names, PAC id), Anthropic first. Next in the same project, not dropped: any company, with a resolver step that shows the employer spellings found and lets the person untick spellings (rule 3: "ANTHROPIC" also matches other employers by words).

## Constraints

Product rules 1 to 8 in CLAUDE.md. Design: `docs/design/DESIGN.md` and the mockups (read all ten before drawing; I have read 04 only). Follow the server-written component pattern of `BillTimeline` and `MemberProfile`: the model never types a name or amount. The existing agent tool `get_committee_money` (one FEC committee's receipts) is unrelated; do not reuse its name. No deploys, no Neon main or production writes, no model or Monid calls in tests.

## Left to the builder

Component and file names; how the recogniser reads "committee and company" out of a question; the node cap for a server-drawn map; how the saved snapshot carries the board (the share's 1 MB cap, `MAX_SHARE_BYTES`) and how the example is made (the existing examples came from the Share button on live runs, so the live path must work first); the three open data concerns (FEC "authorized" committees currently dropped, decision 053 out of date, four members' gaps against the draft unexplained); test plan.
