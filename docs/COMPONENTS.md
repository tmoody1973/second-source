# Second Source: OpenUI component library

Dec 12, 2026 · @Tarik Moody

## How the kit works

The plan names 41 components in five groups, plus a layout group; the model composes every screen from them and cannot use anything else. Phase 1 builds and registers 29 (`lib/openui/library.tsx`, `lib/openui/panel-library.tsx`, `lib/openui/definitions.ts`). Each table below says which: **Built** is registered and drawn today; **Planned (not built in Phase 1)** is design only, and a model that writes one has its line dropped. Counts are at the end.

**The pipeline**

1. Each component is declared with OpenUI's `defineComponent`: a name, a typed list of properties, a one-line description the model reads, and the React code that draws it.
2. Components are collected into a library with `createLibrary`.
3. The library generates the system prompt, so the model is told exactly which components exist and what each accepts.
4. The eve agent replies in OpenUI's language, one line per component.
5. The `Renderer` in the browser draws the screen as the reply streams in.

**Settings that must be on**

| Setting | Enables | Used for |
| --- | --- | --- |
| Tool calls | Built-in data reads and writes, and running them from a button | Live dials, pinning, saving a watch, recording a check |
| Bindings | Named variables on the screen, and setting or resetting them | Date range, threshold, selected node, person |

**One library per person**

The person setting picks which library the prompt is generated from. Everyone gets the map, evidence and testing groups; controls and outputs differ. Phase 1 builds three people: Everyone (the default: the reporter's screen in plain words), Reporter and Broadcast. Student, Advocacy and Company are planned; the switch hides them and they fall back to the reporter library (`lib/openui/persons-core.ts`).

| Person | Added or emphasized | Left out |
| --- | --- | --- |
| Reporter | Lead card, check steps, memo, citation list, call sheet | Explainer, self-audit report |
| Student | Explainer, filing card with labelled parts, practice-case banner, citation list | Call sheet, self-audit report |
| Advocacy staffer | Target board, call sheet, one-pager | Self-audit report |
| Company | Reconcile table, peer comparison, self-audit report | Call sheet |
| Broadcast | Path view, storyboard, large-type variants of evidence components | Forms and editors |

**Conventions for every component**

- Every figure takes a `sourceRef`, and renders a source chip that opens the filing.
- Every link or claim takes a `tier`: ground truth, corroborated, tentative or lead.
- Every component has a large-type variant for presentation mode.
- Property names and exact syntax should be checked against the current OpenUI documentation when building; the names below are this project's, not OpenUI's.

## Map components

Five components draw the map; three are built. The canvas is built on React Flow and registered as an OpenUI component, so the model adds nodes and links by emitting lines and the map grows as they arrive.

| Component | Status | What it shows | Key properties | What the person can do |
| --- | --- | --- | --- | --- |
| `MapCanvas` | Built | The whole map, with pan and zoom | nodes, links | Drag, zoom, tap empty space to clear selection |
| `MapNode` | Built | One organization, member, lobbyist, firm, committee or bill | id, kind, label, sublabel, tier. The server writes the rest; the model cannot set a box's state, and a box needs a record behind its id | Tap to select and open its panel |
| `MapLink` | Built | One connection | from, to, relationship, sourceRef, tier | Tap a solid link to open its filing; tap a dashed link to see that it needs a check |
| `BranchCluster` | Planned (not built in Phase 1) | A collapsed group of nodes, with a count | parentId, count, kinds | Tap to expand |
| `PathView` | Planned (not built in Phase 1) | The shortest chain between two nodes, laid out left to right | fromId, toId, steps | Step forward and back one link at a time |

**Node kinds and how each is drawn**

Every node is the same square box with a 2px bone border, as in mockup 07; the kind is written as a text tag, never shown by shape. A lead is filled coral. A selected node has a coral border. An unconfirmed node has a dashed border.

| Kind | Tag | Sublabel shows |
| --- | --- | --- |
| Organization | Organization | Type: company, PAC, trade group, nonprofit |
| Member of Congress | Member of Congress | Chamber and state |
| Lobbyist | Lobbyist | Firm |
| Lobbying firm | Lobbying firm | Number of clients on this map |
| Committee | Committee | Chamber |
| Bill | Bill | Number and latest action |
| Lead | Lead (coral fill) | Pattern name in plain words, and holds or dropped |

**Rules**

- Solid line for ground truth; dashed for everything else.
- At most 12 new nodes per model reply, so a response never floods the map.
- A dropped lead and its links turn grey and stay.

## Evidence components

Nineteen components show records in the side panel: eleven are built for the model to use, three are written only by the server, and five are planned. The model picks among the built ones by what the selected node is and what was asked.

| Component | Status | What it shows | Key properties | Used for | Records |
| --- | --- | --- | --- | --- | --- |
| `Ledger` | Built | Rows of donations or payments with a running total | rows (date, from, to, amountUsd, sourceRef), groupBy, total | Organization, member | FEC, lobbying |
| `Timeline` | Built | Dated events on one line, with markers for votes | events (date, label, kind, sourceRef), highlightRange | Bill, timing leads | Congress, FEC, lobbying |
| `PeerComparison` | Built | One subject against its peers on one measure | subject, peers, measure, unit | Organization, firm | Lobbying, FEC |
| `CareerLine` | Built | A person's posts in order, government and private | posts (title, employer, from, to, sourceRef) | Lobbyist, member | Lobbying |
| `MoneyFlow` | Planned (not built in Phase 1) | Bands from sources to recipients, width by dollars | flows (from, to, amountUsd), topN | Committee, industry questions | FEC |
| `StatementVsMoney` | Planned (not built in Phase 1) | A public statement beside the related money | statement (text, date, url), ledgerRef | Member | Press releases, FEC |
| `FilingDiff` | Planned (not built in Phase 1) | A filer's usual wording with the one filing that differs | usualText, thisText, filingRef | Firm, "slip" leads | Lobbying |
| `FilingCard` | Built | One filing broken into labelled parts | filingRef, parts (label, value, explain) | Any link; student mode | All |
| `StatTile` | Built | One figure with its unit and source | value, unit, label, sourceRef | Any screen | All |
| `Explainer` | Planned (not built in Phase 1) | A plain-language note on a term or step | term, text, example | Student mode; practice case | Written content |
| `TargetBoard` | Planned (not built in Phase 1) | Members ranked on a chosen measure, with committee role | members (name, role, measureValue), measure | Advocacy | Congress, FEC |
| `MemberCard` | Built | A member of Congress: portrait, party, state, time in office, committees, bills on the map and money received | member (name, portraitUrl, party, state, chamber, since), committees, bills, received | All | Congress, FEC; congress-legislators for committees if needed |
| `Bars` | Built | Amounts or counts per name, as bars with each figure written out and the records behind it | rows (name, value, sourceRefs) | Organization, firm, bill | Lobbying |
| `SourceChip` | Built | Built | The filing behind a figure (listed with the testing group below as well) | sourceRef, label, date | Any screen | All |
| `NoRecords` | Built | The source answered and had no records; draws nothing on the map (rule 5) | source, query | Any screen | All |
| `CouldNotCheck` | Built | The source did not answer, with the cause and a Retry; never used for no records | source, cause | Any screen | All |
| `BillTimeline` | Built, server only | The bill card: number, title, Congress's summary, sponsor and co-sponsors, where it is in the process, and the lobbying forms that name it per quarter. Written by the server from the bill's Congress.gov record; never offered to the model | written by the server (`lib/bill/card.ts`) | Bill | Congress, lobbying |
| `MemberProfile` | Built, server only | A sponsor or co-sponsor inside the bill card: photo, chamber, party, state, committees, official website and accounts | written by the server (`lib/member/card.ts`) | Bill | Congress, congress-legislators |
| `CommitteeBoard` | Built, server only | One committee's seats against one company's money records: a table with employee gifts, the PAC's gifts and lobbyists' gifts in three columns never added, each figure opening its filings; a sort button per column (alphabetical stays the default); the PAC question with yes and no; for a company resolved by its spellings, the lobbying client question (decision 067: lda.gov's near client records by id, unticked, with their form counts, "Count the ticked records" and "None of these"; lobbyists cells say "Not counted" until it is answered); shared joint committees, rows set apart, and "how this was counted" | written by the server (`lib/money/board`, `committeeBoardStatement`) | Committee | FEC, lobbying, congress-legislators |

**Default screen by node kind**

| Node | Screen the model usually composes |
| --- | --- |
| Organization | Stat tiles, `Ledger` of money given, lobbying by quarter in `Timeline`, `PeerComparison` |
| Member of Congress | `Ledger` of donors, committee seats, vote `Timeline`, `StatementVsMoney` |
| Lobbyist | `CareerLine`, client list, own donations in `Ledger` |
| Lobbying firm | Client list, income by quarter, `FilingDiff` where a filing breaks pattern |
| Committee | Member list, bills referred, `MoneyFlow` into members |
| Bill | `Timeline` of actions and votes, sponsors, organizations that lobbied on it |

These are defaults in the agent's instructions, not fixed templates. The question changes the composition: "was the timing unusual?" leads with `Timeline`; "how does this compare?" leads with `PeerComparison`.

## Testing components

Eight components carry the method: a lead, the checks that could kill it, and how sure each claim is. Seven are built (`SourceChip` is registered with the evidence group); `ReconcileTable` is planned.

| Component | Status | What it shows | Key properties | What the person can do |
| --- | --- | --- | --- | --- |
| `LeadCard` | Built | One lead in plain words, with its evidence and status | leadId, headline, patternName, evidenceRefs, status (open, holds, dropped) | Open it, pin it, dismiss it |
| `CheckSteps` | Built | The ordinary explanations to rule out, as a list of steps | leadId, steps (id, question, state, resultText, evidenceRefs) | Tap a step to run it; see the result and its evidence |
| `VerdictChip` | Built | Holds, dropped or still open. Its status is the server's, never the model's | status, reason | Tap for the reason |
| `TierChip` | Built | How strong the evidence for a claim is. Its tier is the server's, never the model's | tier | Tap for what the tier means |
| `SourceChip` | The filing behind a figure | sourceRef, label, date | Tap to open the filing |
| `ReconcileTable` | Planned (not built in Phase 1) | Two lists side by side with matched and unmatched rows | leftRows, rightRows, matches, leftLabel, rightLabel | Mark an unmatched row as explained, with a note |
| `NearMatch` | Built | Two records that might be the same person or company | a, b, sharedFields, differingFields | Confirm, reject or leave open |
| `EntityPicker` | Built (listed with testing above) | Built | Several records answer to one name; the person picks one and nothing merges (rule 3). Sets `$selectedEntity` | name, candidates | Pick one |

**How a check runs**

1. The person taps a step in `CheckSteps`.
2. The screen runs the check through a built-in write, without a new model reply.
3. The step shows its result and evidence. When every step is answered, the `VerdictChip` on the lead changes.
4. On the map, the lead's node and links update: still dashed, now solid, or greyed.

**First six lead types, from the toolkit's lobbying hunts**

The checks are the toolkit's own kill checks, from its pattern library (`docs/Investigation_Records_Map.md`, Latent Trace, CC BY 4.0), shortened for the screen. Decision 009 says which ones code settles and which ones need the person.

| Plain name on screen | What it means | Kill checks |
| --- | --- | --- |
| Spending far outside this filer's normal | One filing is an outlier against the filer's own history | A quarterly figure set against a year-to-date one; an amendment; a merger of registrants |
| One-time top-tier client | A client seen once, for a very large sum | The client files under another name; the engagement spans a registration and a termination |
| Copy-and-paste filings | Many filings share identical wording | The phrase is the form's own suggested wording |
| The filing that breaks the pattern | A high-volume filer wrote one unusually specific report | The filer changed counsel or software; the named office is boilerplate elsewhere |
| Former official now lobbying | A lobbyist's listed past post touches the office being lobbied | The cooling-off bar did not apply; the contact is documented as permitted |
| Foreign entity listed on a client's filing | The client's filing lists a foreign entity with a stake in or funding of the client | The registrant is exempt from FARA because it registered under the LDA (confirmed before it is stated); the foreign holding is below the line |

## Control components

Eight components let the person steer. Each is bound to a named variable, so changing it updates the screen without another model reply. Phase 1 builds `PersonSwitch` (Everyone, Reporter, Broadcast) as an OpenUI component; the question box is the app's own input, not an OpenUI component. The rest are planned.

| Component | Status | What it does | Bound variable | Arrives already set when |
| --- | --- | --- | --- | --- |
| `AskBox` | Built, as the app's question box (not registered with OpenUI) | Takes a question, bill number, name or pasted text | none; sends to the agent | Always present at the top |
| `PersonSwitch` | Built | Chooses reporter, student, advocacy, company or broadcast | `$person` | The account has a default |
| `EmployerPicker` | Built, as the app's own control (not registered with OpenUI; `components/controls/EmployerPicker.tsx`, decision 066) | For a company not set up for the committee board, lists the employer spellings FEC's summary files employees' gifts under, each with "N gifts on file (FEC's count)" (or, when only part of FEC's summary was read, "N gifts in the rows read (FEC may list more)"), as labelled checkboxes in a fieldset, and builds the board from exactly the ticked set. Says plainly when no spellings were found, says "could not check" with a Try again when FEC did not answer, and disables Build with a plain line when nothing is ticked | none; the ticked spellings go to `/api/ask` with the question | The typed name, or the same name with Inc, Corp, LLC and the like, starts ticked; every other spelling starts unticked |
| `DateRange` | Planned (not built in Phase 1) | Limits records to a period | `$dateFrom`, `$dateTo` | The question names a period, such as "this year" |
| `Threshold` | Planned (not built in Phase 1) | Sets a minimum dollar amount | `$minAmount` | The question names an amount, such as "over $50,000" |
| `MoneySourceToggle` | Planned (not built in Phase 1) | Counts PAC money, employees' donations, or both | `$moneySource` | The question says which, or defaults to PAC only |
| `EntityPicker` | Chooses among several matches for a name | `$selectedEntity` | A name matches more than one record |
| `CompanyListEditor` | Planned (not built in Phase 1) | Shows and edits the list that defines an industry | `$companyList` | The question uses an industry word, such as "AI companies" |
| `WatchForm` | Planned (not built in Phase 1) | Sets up a recurring alert | subject, threshold, cadence fields | The person says "watch", "alert me" or "keep an eye on" |

**The pattern the judges asked for**

The brief's example is "quiet at night, but let Mum through" returning exactly those settings, already set. Planned (not built in Phase 1): here, "pharma money to Senate Finance members since 2023 over $10,000" returns a screen whose `CompanyListEditor`, committee filter, `DateRange` and `Threshold` are all filled in, with the ledger beneath them already reflecting those values.

## Output components

Nine components turn the work into something a person takes away or returns to: the eight below and `CoverageList`. Phase 1 builds `CallSheet` and `CoverageList`; the rest are planned. The app's own Share button saves a replayable copy of an investigation (`/s/<id>`); it is not an OpenUI component.

| Component | Status | What it produces | Key properties | Mainly for |
| --- | --- | --- | --- | --- |
| `Memo` | Planned (not built in Phase 1) | A short written summary of pinned leads, each claim linked to its filing | title, sections, pinnedRefs | Reporter |
| `CitationList` | Planned (not built in Phase 1) | Every source used on the map, formatted | sourceRefs, style | Reporter, student |
| `CallSheet` | Built | Who to contact, their role on the bill, and the relevant facts | contacts (name, role, facts) | Reporter, advocacy |
| `OnePager` | Planned (not built in Phase 1) | A printable brief on one bill and the interests around it | billRef, keyFigures, organizations | Advocacy |
| `SelfAuditReport` | Planned (not built in Phase 1) | What an organization's own filings show, with unmatched items listed | orgRef, findings, unmatchedRows | Company |
| `QueueCard` | Planned (not built in Phase 1) | One new item from a watch, on the home screen | recordRef, headline, watchName | Everyone |
| `ExportMenu` | Planned (not built in Phase 1) | Download as image, memo or FollowTheMoney data | investigationId, formats | Everyone |
| `Storyboard` | Planned (not built in Phase 1) | A locked sequence of map steps and screens for presenting | steps (pathStep, panelRef, caption), locked | Broadcast |

**What the person can do on each**

- `QueueCard`: chase (opens a map centered on the item), dismiss, or pin.
- `Memo`, `OnePager`, `SelfAuditReport`: edit the wording before export; figures stay tied to their sources and cannot be retyped.
- `Storyboard`: reorder steps, write captions, then lock. A locked storyboard replays from saved records and makes no live requests.

**Web coverage (built)**

The ninth output, `CoverageList`, shows news coverage related to a box or a lead, marked as web results and kept apart from filings (rule 2). It is a button: the person asks, and it searches. Only the server writes it; it is never offered to the model, so a model never decides when the web is searched.

## State, data reads, writes and actions

**Phase 1 status.** The tables below are the plan. Phase 1 builds eight tools in `lib/tools/handler.ts`: the reads `get_filing`, `get_lead` and `get_links`; the writes `run_check` and `resolve_near_match`; and `web_coverage`, `check_article` and `member_said`. It builds the `$person` and `$selectedEntity` variables. The other reads, writes and variables are planned (not built in Phase 1).

Screens use seven variables, ten reads, eight writes and four actions. Reads and writes run in the browser through the renderer's tool provider, which calls Next.js routes; those routes share code with the eve agent's tools but are not eve tools themselves. The tool provider decides which of them a screen may call.

**Variables**

| Variable | Holds | Set by |
| --- | --- | --- |
| `$person` | Reporter, student, advocacy, company or broadcast | `PersonSwitch` |
| `$selectedNode` | The node whose screen is open | Tapping a `MapNode` |
| `$dateFrom`, `$dateTo` | The period in view | `DateRange` |
| `$minAmount` | Minimum dollar amount | `Threshold` |
| `$moneySource` | PAC, employees or both | `MoneySourceToggle` |
| `$companyList` | The companies that define an industry | `CompanyListEditor` |

**Reads (no model call)**

| Tool | Returns | Used by |
| --- | --- | --- |
| `get_node_profile` | Name, kind, identifiers, summary figures | Every node screen |
| `get_links` | A node's connections, with tier and source | `MapCanvas` |
| `get_ledger` | Donations or payments, filtered by the variables | `Ledger`, `MoneyFlow` |
| `get_lobbying_by_quarter` | Spend or income per quarter | `Timeline`, `PeerComparison` |
| `get_career` | A lobbyist's past posts | `CareerLine` |
| `get_bill_timeline` | Actions, sponsors, committee, votes | `Timeline` |
| `get_peer_set` | Comparable organizations and their figures | `PeerComparison` |
| `get_filing` | One filing, in labelled parts | `FilingCard`, `SourceChip` |
| `get_lead` | A lead, its evidence and its checks | `LeadCard`, `CheckSteps` |
| `get_queue` | New items from watches | `QueueCard` |

**Writes**

| Tool | Does | Triggered from |
| --- | --- | --- |
| `run_check` | Runs one check and stores the result | `CheckSteps` |
| `pin_item` | Keeps a node or lead on the investigation | `LeadCard`, `MapNode` |
| `resolve_near_match` | Records confirm, reject or leave open | `NearMatch` |
| `explain_unmatched` | Marks a reconcile row as explained | `ReconcileTable` |
| `save_watch` | Creates a watch | `WatchForm` |
| `update_queue_item` | Chased, dismissed or pinned | `QueueCard` |
| `lock_storyboard` | Freezes a sequence for presenting | `Storyboard` |
| `export_map` | Produces the image, memo or data file | `ExportMenu` |

**Actions that go back to the agent**

| Action | Sends | Result |
| --- | --- | --- |
| Go deeper | "Expand from this node" with its id | New nodes and links stream onto the map |
| Ask about this | The question plus the selected node | A new composed screen in the side panel |
| Draft output | "Write the memo" or call sheet, one-pager, self-audit | The matching output component |
| Open source | The filing's address, handled by the app | The filing opens in a new tab |

**A sketch of one generated screen**

This shows the shape of what the model writes for an organization. Argument order and exact syntax must be checked against the OpenUI documentation.

```
$dateFrom = "2026-01-01"
$dateTo = "2026-12-31"
$minAmount = 50000
given = Query("get_ledger", {nodeId: "org_123", from: $dateFrom, min: $minAmount}, {rows: []})
pin = Mutation("pin_item", {nodeId: "org_123"})
range = DateRange("dates", $dateFrom, $dateTo)
floor = Threshold("minAmount", $minAmount)
money = Ledger(given.rows, "recipient")
keep = Button("Pin", Action([@Run(pin)]))
deeper = Button("Go deeper", Action([@ToAssistant("Expand from org_123")]))
root = Stack([range, floor, money, keep, deeper])
```

Bound controls take a name first, which the component passes with its `$variable` to OpenUI's `useStateField`; their value props are declared with `reactive()`. `Query` and `Mutation` stay top-level statements. This sketch has not yet been run through the parser; Phase 0 checks it.

## Presentation mode and build order

Presentation mode reuses the same components at a larger scale; the build order starts with the map and one evidence screen so the core loop is visible on day one. Phase 1 builds the Broadcast person's large-type panel frame; `PathView`, `Storyboard` and locked playback are planned (not built in Phase 1).

**Presentation mode**

| Rule | Detail |
| --- | --- |
| Layout | 16:9, map on the left two-thirds, one evidence component on the right |
| Type | Large-type variants; nothing essential under 28 pixels at 1080p |
| Motion | `PathView` draws one link per tap |
| What is shown | Only links and leads marked ground truth or "holds" |
| Sources | A source line under every figure, always visible |
| Locked playback | A locked `Storyboard` replays saved records, with no model or network calls |
| Controls | Forward, back, and jump to step; no forms or editors |

**Build order**

1. `MapCanvas`, `MapNode`, `MapLink`, fed by a hand-written sample, to prove the model can stream a map.
2. `SourceChip`, `StatTile`, `Ledger` and `Timeline`, with `get_ledger` and `get_bill_timeline` live.
3. `DateRange`, `Threshold`, `MoneySourceToggle` bound to variables, to prove dials work without the model.
4. `LeadCard`, `CheckSteps`, `VerdictChip`, `TierChip`, with `run_check`.
5. `CareerLine`, `PeerComparison`, `FilingCard`, `FilingDiff`, `MoneyFlow`, `StatementVsMoney`.
6. `PersonSwitch` and the per-person libraries; `Explainer` and `TargetBoard`.
7. `WatchForm`, `QueueCard`, and the home screen.
8. `EntityPicker`, `NearMatch`, `CompanyListEditor`, `ReconcileTable`.
9. `Memo`, `CitationList`, `CallSheet`, `OnePager`, `SelfAuditReport`, `ExportMenu`.
10. `BranchCluster`, `PathView`, `Storyboard`, and presentation mode.

**Layout components (built, not in the plan's 41)**

| Component | What it does |
| --- | --- |
| `Panel` | The side panel for the selected box: a title, then its pieces, each in its tab |
| `Section` | A titled part of the panel: a heading, one plain line on what it shows, then its components |
| `Stack` | Root: the map, then the side panel |
| `TextBlock` | A short plain sentence of records-and-dates text |

**Component count**

Built and registered in Phase 1, by the group each is registered in:

| Group | Built | Components |
| --- | --- | --- |
| Map | 3 | `MapCanvas`, `MapNode`, `MapLink` |
| Evidence | 11 | `SourceChip`, `StatTile`, `Ledger`, `Timeline`, `FilingCard`, `Bars`, `CareerLine`, `PeerComparison`, `MemberCard`, `NoRecords`, `CouldNotCheck` |
| Testing | 6 | `LeadCard`, `CheckSteps`, `VerdictChip`, `TierChip`, `NearMatch`, `EntityPicker` |
| Server only | 4 | `BillTimeline`, `MemberProfile`, `CommitteeBoard`, `CoverageList` |
| Outputs | 1 | `CallSheet` |
| Controls | 1 | `PersonSwitch` |
| Layout | 4 | `Panel`, `Section`, `Stack`, `TextBlock` |
| Total | 30 | |

Planned (not built in Phase 1), 20: `BranchCluster`, `PathView`, `MoneyFlow`, `StatementVsMoney`, `FilingDiff`, `Explainer`, `TargetBoard`, `ReconcileTable`, `DateRange`, `Threshold`, `MoneySourceToggle`, `CompanyListEditor`, `WatchForm`, `Memo`, `CitationList`, `OnePager`, `SelfAuditReport`, `QueueCard`, `ExportMenu`, `Storyboard`. The question box (`AskBox` in the plan) is built as the app's own input, not as an OpenUI component.

## Sources

- [OpenUI](https://www.openui.com/) and [its repository](https://github.com/thesysdev/openui)
- [OpenUI renderer notes for Lynx](https://lynxjs.org/next/react/genui/openui.html), for state, reads, writes and actions
- [Latent Trace toolkit](https://github.com/latentrace/toolkit), for the lead types, checks and evidence tiers
- [Burn The Chat](https://www.burnthechat.com/), for the judging brief
