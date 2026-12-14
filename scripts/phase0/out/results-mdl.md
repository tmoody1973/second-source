# Phase 0 results: model test, A11 Autofix, answer key (prefix `mdl`)

Run December 14, 2026. Every figure below comes from a saved file in `scripts/phase0/out/`:
`mdl-results.json` (per-reply metrics), `mdl-summary.md` (tables built from it by `mdl/summarize.mjs`),
`mdl-replies/` (raw replies), `mdl-autofix.json`, `mdl-gateway-models.json` (prices), and `answer-key/`.
Code: `scripts/phase0/mdl/` (`library.mjs`, `run.mjs`, `summarize.mjs`, `autofix.mjs`, `answer-key.mjs`).

## Model test table

**Set-up.** A 14-component throwaway library close to `COMPONENTS.md` (Stack root; MapCanvas, MapNode{id, kind, label, recordId}, MapLink{from, to, recordId, solid, relationship}; Panel with LeadCard, CheckSteps/CheckStep, FilingCard/FilingPart, Explainer, WatchForm, NoRecords, TextBlock), built with `@openuidev/lang-core` 1.3.0 `defineComponent`/`createLibrary`. The spec is the shape `openui generate --spec` writes (`{...library.toSpec(), schema: library.toJSONSchema()}`, saved as `mdl-openui.spec.json`), and both system prompts come from OpenUI's own `generateSystemPrompt` (`mdl-system-prompt.txt`, 5,423 chars; `mdl-system-prompt-edit.txt` with `editMode: true`, 6,561 chars). No examples and no tools were passed in the prompt options. The record cache is 15 real 2026 filings from `ai-filings-2026-ordered.json` (11 registrations from DLA Piper, Invariant and BGR, plus Character.AI's registration and three quarterly reports via Hogan Lovells), saved as `mdl-record-cache.json`, sent as JSON in every user message.

Requests: (1) reporter, "Who started lobbying on AI bills this year?"; (2) student, same; (3) "go deeper" on a node from that model's own reply 1, in edit mode, with reply 1 as the previous assistant turn; (4) "Watch for new filings by FIVETRAN, INC."; (5) "What AI lobbying has Hasbro, Inc. filed this year?" (0 filings name Hasbro among all 2,731 saved AI filings). Each model got all five three times (runs 1 to 3), `stream: true`, through `POST https://ai-gateway.vercel.sh/v1/chat/completions`. "Valid" is the `isValid` rule from `autofix.mdx` on `createParser(spec.schema, spec.root)`; for request 3 it is the program after `mergeStatements(reply1, patch)`.

**Per model, 15 replies each**

| Model | Valid | Record IDs not in cache | Median first token s | Median total s | Reply 1 total s (3 runs) | Tap (req 3) first token / total s (3 runs) | First MapNode line, run 3: req 1 / req 3 s | Mean cost per reply $ | Total spend $ |
|---|---|---|---|---|---|---|---|---|---|
| anthropic/claude-sonnet-5.5 | 15/15 | 0 | 5.89 | 20.4 | 30.93 / 29.95 / 26.11 | 10.84, 8.56, 10.61 / 24.08, 17.79, 24.58 | 10.01 / 11.81 | 0.0547 | 0.8207 |
| openai/gpt-6-luna-fast | 15/15 | 0 | 2.98 | 4.47 | 12.43 / 17.28 / 16.7 | 3.99, 2.98, 1.93 / 6.16, 4.47, 3.38 | 10.84 / 2.51 | 0.0023 | 0.0343 |
| google/gemini-3.8-flash | 15/15 | 0 | 11.62 | 19.83 | 22.21 / 25.64 / 27.42 | 18.46, 10.15, 19.04 / 27.15, 19.83, 29.76 | 17.14 / 19.93 | 0.0164 | 0.2462 |

Total spend for all 45 replies (gateway-reported `usage.cost`): **$1.1013**.

The full 45-row table (tokens, reasoning tokens, nodes, links, solid links, NoRecords count, first statement time) is in `mdl-summary.md`. "First MapNode line" was added for run 3 only, because the first complete statement is always `root = Stack([...])`, which draws nothing; Gemini writes its panel before its map (in run 2 its first MapNode was line 26 of 44).

**Other measured points**

- **Record IDs.** No reply named a recordId (or any UUID-shaped string) outside the cache: 0 across 45. A second, stricter check (`summarize.mjs`) asked whether each solid link's cited filing actually names both ends of the link (loose text match on the node labels): 0 misses across every solid link drawn. One Sonnet tap drew a solid link from lobbyist Paul Nemetz to "Rep. Josh Gottheimer"; the cited filing's covered-position field reads "Scheduler, Rep. Josh Gottheimer (2019-2021)", so it is grounded, but it puts a member of Congress on the map from a lobbyist's past job.
- **No records (request 5).** All 9 replies used NoRecords and drew 0 links and 0 nodes. Gemini added an unrequested WatchForm for Hasbro in all 3 of its runs.
- **Watch (request 4).** All 9 replies produced a WatchForm for FIVETRAN, INC. with clientId 73516 filled from the record.
- **Edit mode (request 3).** Every patch merged into a valid program, and no patch was valid on its own (expected: it refers to statements from reply 1). Patches were 26 to 38 statements for Sonnet and Gemini and 7 to 11 for Luna; 0 or 1 statement per patch was an unchanged copy of reply 1, so the size is new nodes and links, not re-emission. Every patch re-declares the whole `MapCanvas` (or its `nodes`/`links` arrays). In 8 of 9 patches that statement comes before the new MapNode statements it lists (Gemini run 1 is the exception), so a merge that adds finished lines as they stream sees references to nodes that have not arrived yet.
- **Map coverage varies for Luna.** Its reporter reply drew 2 nodes in run 1 and 12 in run 2; its student reply drew 12, 2 and 5. Sonnet drew 12 every time on requests 1 and 2 (the 12-node cap), Gemini 11 or 12.
- **Reasoning.** All three models spent reasoning tokens before writing (for example in run 3, request 1: Sonnet 1,124, Luna 1,690, Gemini 2,703, from `usage.completion_tokens_details`), and the gateway streamed no reasoning text, so first-token time is mostly thinking time.
- **Wording.** No reply said "lobbied for" or "lobbied against". Three replies (Sonnet run 2 watch, Luna run 2 student, Luna run 3 reporter) contain "lobbying for the first time" or "lobbying for a client", which a plain phrase filter for "lobbying for" would wrongly flag.
- **Prices.** `GET https://ai-gateway.vercel.sh/v1/models` does list pricing (saved in `mdl-gateway-models.json`): per token, Sonnet 5.5 input $0.000002 / output $0.00001; Luna-fast $0.0000002 / $0.000001; Gemini 3.8 Flash $0.00000075 / $0.00000375. The streamed `usage` also carries `cost`, `market_cost` and `gateway_cost`, which are the figures used here; they include cache discounts (Luna and Gemini replies showed `cached_tokens` up to 7,570).

## A11

Check A11 (decision 004): does the Thesys key work on Autofix, and how long does one repair take? Script `mdl/autofix.mjs`, results `mdl-autofix.json`.

Input: Sonnet's valid run-1 reporter reply, broken two ways: one MapLink's `solid` set to the string `"yes"` (local parser: `type-mismatch`) and the last line cut 25 characters short (local parser: `incomplete`). Saved as `mdl-replies/autofix_input-broken.txt`. Request shape as in `autofix.mdx` "Without an SDK": `POST https://api.thesys.dev/v1/autofix`, `Authorization: Bearer`, first message a system turn from `generateSystemPrompt({ cloud: true, library: spec })`, generation last as an assistant turn.

| Call | Context before the generation | HTTP | fix_summary.status | Seconds | Fixed text parses (isValid) |
|---|---|---|---|---|---|
| Broken, with the record-laden user turn | 21,787 chars | 400 "messages must hold at most 8000 characters before the generation" | none | 0.47 | n/a |
| Broken, question only | 69 chars | 200 | `fixed` | 4.57 | yes; 0 record IDs outside the cache |
| Valid, question only | 69 chars | 200 | `already_valid` (usage 0 tokens) | 0.10 | yes, returned unchanged |

- **Key variable.** The key in `OPENUI_CLOUD_API_KEY` works as the Bearer token. `THESYS_API_KEY` is not set in `.env.local`; the script mapped the value in-process (no `@openuidev/server` package used, `.env.local` not edited). `@openuidev/server`'s `OpenUIClient` reads `THESYS_API_KEY`, so the rename the design doc lists is still owed before that package is used.
- The repaired text was byte-identical to the original valid reply, including the cut-off tail `Michael Fleischman, Tony Samp")])`. Those names appear elsewhere in the same generation, so the fixer completed content as well as syntax.
- `fixed_errors` listed only `incomplete`, although the `type-mismatch` was also repaired.

## Answer key

Toolkit clone at commit `622899bf3c22ae4e3961e939b617001694156d44` (December 13, 2026), code unchanged. Read first: `README.md`, `wt/sources/lda/run_lda.py`, `lda_client.py`, `lda_parse.py`, `lda_hunts.py`.

**API host.** The client already points at the new host: `lda_client.py` sets `API = "https://lda.gov/api/v1"` (with `LEGACY_API = "https://lda.senate.gov/api/v1"` defined but not the default), so no option or edit was needed. One leftover: `lda_hunts.py` keeps `PRINT_URL = "https://lda.senate.gov/filings/public/filing/%s/print/"`, used only when a staged filing has no `filing_document_url`. In this run every output row carried the lda.gov URL from the API; a search of all staged and hunt files for `lda.senate.gov` found none. The port should point its fallback at lda.gov.

**Command** (wrapped by `scripts/phase0/mdl/answer-key.mjs`, run as `node --env-file=../../../.env.local answer-key.mjs`; the key reaches Python only through the environment, which `wt.graphdb._env.env` reads; the toolkit has no `.env`). Isolated mode `python3 -I` (Python 3.15.2), toolkit put on `sys.path` explicitly:

```
python3 -I -c 'import sys; sys.path.insert(0, "<toolkit>"); from wt.sources.lda.run_lda import main; sys.exit(main(["--filings","--f","filing_year=2026","--f","filing_specific_lobbying_issues=\"artificial intelligence\"","--page-size","25","--max-pages","200","--outdir","scripts/phase0/out/answer-key/","--job","filings_2026_quoted_ai"]))'
python3 -I -c 'import sys; sys.path.insert(0, "<toolkit>"); from wt.sources.lda.lda_hunts import main; sys.exit(main(["--filings",".../filings.csv","--activities",".../activities.csv","--foreign",".../foreign_and_affiliated.csv","--out","scripts/phase0/out/answer-key/hunts_2026_quoted_ai"]))'
```

Full commands with absolute paths are in `answer-key/run-log.json`.

**Runtime.** Staging 305.5 s (159 pages of 25 at the client's own 0.6 s pacing), exit 0. Hunts 0.96 s, exit 0.

**Staged** (`answer-key/filings_2026_quoted_ai/`): "staged 2731 distinct filings from 3959 of 3959 result rows (48699 activity rows, 6576 covered positions, 38 foreign or affiliated)". Not truncated. The 2,731 matches the de-duplicated count in the shared brief. `convictions.csv` is header-only (no conviction disclosures in this set). Files: `filings.csv`, `activities.csv`, `foreign_and_affiliated.csv`, `convictions.csv`, `search_log.csv`, `RUN_DIGEST.md`, sha256 manifest.

**Hunts** (`answer-key/hunts_2026_quoted_ai/`, one CSV each plus `RUN_DIGEST.md` and a manifest). All six ran; none NOT RUN.

| Hunt | Rows | Breakdown |
|---|---|---|
| peer_anomalies | 25 | |
| one_shot_whales | 0 | CSV is header-only |
| boilerplate | 1,371 | repeat 1,335, herd 26, mill 10 |
| slips | 193 | long_description 177, rare_field:covered_positions 8, rare_field:foreign_entities 6, rare_field:affiliated_organizations 2 |
| revolving_door | 2,104 | chamber 1,990, body_named 114 |
| foreign_principals | 20 | all `fara_check` pending |

Two real rows, copied from the CSVs:

- peer_anomalies: filing `1bd28579-d0e7-4a9b-88ea-c6beec623d7c`, INVARIANT LLC, Q3, client SECURE AI PROJECT, income 10000 against a group median of 80000 (n 23, score -4.88, direction low).
- foreign_principals: filing `0200656a-c22b-464c-a506-6fe1932e4dde`, client FANUC AMERICA CORPORATION, registrant DLA PIPER LLP (US), foreign entity FANUC CORPORATION, ownership 100.00, country JP. The same filing is a `slips` row ("foreign_entities empty on 34 of 36 filings" for DLA Piper) and is in the model test's record cache.

What did NOT RUN: nothing in the pipeline. Not done: the `--expect` known-answer probe (no planted answer was given), and `--fetch-only` (no raw cache saved, so a replay needs a new live pull).

## Cost per reply

From gateway-reported `usage.cost` (`mdl-summary.md`), 15 replies per model:

| Model | Mean, all replies $ | Mean, first answer (requests 1-2) $ | Mean, tap (request 3) $ | Replies per $1 at the overall mean |
|---|---|---|---|---|
| anthropic/claude-sonnet-5.5 | 0.0547 | 0.0666 | 0.0699 | about 18 |
| openai/gpt-6-luna-fast | 0.0023 | 0.0032 | 0.0030 | about 430 |
| google/gemini-3.8-flash | 0.0164 | 0.0198 | 0.0230 | about 61 |

Input was 12,566 to 16,509 tokens for Sonnet and 7,573 to 11,097 for the others with a 15-record cache; a larger cache raises every figure roughly in proportion. Autofix adds a flat charge per repair (decision 004 cites $0.02; this run did not read a price from the response).

## Findings

1. **All three models write valid OpenUI Lang and stayed inside the cache.** 45 of 45 replies parsed valid (patches valid once merged), 0 record IDs outside the cache, 0 solid links whose filing does not name both ends, and all 9 no-records replies drew nothing. On this sample, reliability does not separate the models; speed, cost and map coverage do.
2. **Taps are not live with default reasoning.** Median tap (request 3) total: Luna 4.47 s, Sonnet 24.08 s, Gemini 27.15 s; first MapNode on a tap in run 3: Luna 2.51 s, Sonnet 11.81 s, Gemini 19.93 s. All three spent 1,100 to 2,700 reasoning tokens before writing. On these numbers Luna is the tap model; for first answers, Sonnet drew a full 12-node map every time, while Luna drew 2 nodes in 2 of its 6 first-answer replies. Lowering reasoning effort was not tested and is the obvious next check.
3. **Cost per reply** (gateway `usage.cost`, 15-record cache): Sonnet $0.0547, Gemini $0.0164, Luna $0.0023. A cap of $1 a day per guest is about 18 Sonnet replies or about 430 Luna replies.
4. **Decision 001's streaming merge must expect forward references.** In 8 of 9 edit patches the re-declared MapCanvas comes before the new nodes it lists, so the merge has to keep the old canvas until each new node and link line is complete, then add them one by one, as decision 001 already plans. OpenUI's own `mergeStatements` worked on every finished patch.
5. **Autofix works with the current key, but its context is limited to 8,000 characters.** The repair took 4.57 s, and a valid reply came back `already_valid` in 0.10 s at no charge. A turn that carries the record cache (21,787 chars here) is refused with 400, so the repair call must send the question only, or a trimmed history. The fixer also writes content: it restored truncated lobbyist names from elsewhere in the reply. A repaired reply must go through the same record check as any other, and `fix_summary` can under-report what changed (it listed `incomplete`, not the `type-mismatch` it also fixed).
6. **The toolkit already uses lda.gov**, and its pipeline runs unchanged in `python3 -I` in about 5 minutes for the 2026 AI set. The answer key is saved: six hunts, 3,713 rows in total. `one_shot_whales` returns 0 on this population, so a parity test for that hunt needs a population or fixture where it fires.
7. **Wording checks need more than a phrase list.** No reply said "lobbied for" or "against", but three wrote "lobbying for the first time" or "for a client", which are allowed uses.
