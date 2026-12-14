# Phase 0 brief for helper agents (shared rules)

Project: `/Users/tarikmoody/Projects/second-source`. Read `docs/SCENARIOS.md` (your scenario rows and the results template), `CLAUDE.md` (product rules) and `docs/superpowers/specs/2026-12-14-second-source-design.md` first.

## Hard rules

1. **Never invent a record, name, amount, date or link.** Every claim in your results must come from a response you saved. If a source returns nothing, write "no records found". If you could not do something, say so plainly.
2. **Keys never appear anywhere.** Run scripts with `node --env-file=.env.local scripts/phase0/<file>.mjs`. Never `cat`, print, echo or grep `.env.local`. Use `scripts/phase0/lib.mjs`: `getJson`, `lda`, `fec`, `congress`, `ldaAll`, `save` (redacts keys), `callSummary`. Pipe script output through `sed -E 's/api_key=[^&" ]+/api_key=REDACTED/g'` as well.
3. **Names never merge on a name match alone.** When you join a lobbying client to an FEC committee or donor by name, count the joins that were ambiguous (more than one plausible match) or unconfirmed, and report the count. That number decides how often the near-match screen appears.
4. **Records and dates only.** Say "lobbied on", never "for" or "against", unless the filing says so. No wording that implies motive.
5. **Rate limits.** lda.gov: 120 requests a minute with the key (`ldaAll` already paces itself). OpenFEC: 1,000 an hour. Congress.gov: 5,000 an hour. Count calls per scenario with `callSummary()`.
6. **Throwaway code only.** Scripts go in `scripts/phase0/` with a name that starts with your agent prefix. Raw responses go in `scripts/phase0/out/` via `save()`. Do not create or change anything outside `scripts/phase0/`. No git commands.
7. Check each service's own documentation if a call fails, rather than guessing a parameter name. lda.gov's API is at `https://lda.gov/api/v1/` (not lda.senate.gov). Unknown lda.gov filters are silently ignored, so after adding a filter, compare the count against the unfiltered count.

## Shared facts already established (December 14, 2026)

- **lda.gov's own API spec** (OpenAPI 3.0.2) is saved at `scripts/phase0/out/lda-openapi.yaml`, from `https://lda.gov/api/openapi/v1/`. Use it for endpoint and filter names. There are 38 filters on `/filings/`, including `ordering`, `filing_dt_posted_after`, `filing_amount_reported_min`, `lobbyist_covered_position` and `foreign_entity_*`.
- **Phrase search:** unquoted words are joined with OR. Quote a phrase: `filing_specific_lobbying_issues=%22artificial+intelligence%22`. Sort with `ordering=dt_posted` (prefix `-` to reverse).
- **lda.gov repeats a filing once per matching lobbying activity.** For the quoted phrase in 2026 the API reports count 3,959, but only 2,731 filings are unique; 91 of the 92 repeats checked sat on the same page as the original. Always remove repeats by `filing_uuid`, and never show the API's `count` as a number of filings.
- `scripts/phase0/out/ai-filings-2026-ordered.json` holds those 2,731 unique filings (full filing objects, including `lobbying_activities` with `description`, `general_issue_code`, `government_entities` and `lobbyists` with `covered_position`; also `income`, `expenses`, `filing_type`, `client`, `registrant`). Reuse it rather than refetching.
- **The AI bill for every scenario that needs one: S. 1367, the NO FAKES Act of 2025** (119th Congress). It was introduced on 2025-04-09 and referred to the Senate Judiciary Committee, and its number appears in 91 of the AI filings' activity text. Look for a House companion bill too, and report it if one exists.
- **Current docs:** Congress.gov is in Context7 as `/libraryofcongress/api.congress.gov` and OpenFEC as `/websites/api_open_fec_gov_developers`. Query them before writing a call you are not sure of. lda.gov is not in Context7; use the saved spec.
- Congress.gov has no Senate votes (`/v3/senate-vote` returns 404). Senate votes come from `https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_119_2.xml` and each vote's file `https://www.senate.gov/legislative/LIS/roll_call_votes/vote1192/vote_119_2_NNNNN.xml` (send a browser User-Agent). Each senator carries an `lis_member_id`.
- `https://unitedstates.github.io/congress-legislators/legislators-current.json` maps bioguide, LIS and FEC candidate IDs for current members. Committee membership is in `committee-membership-current.json` and `committees-current.json` at the same address. Congress.gov member records carry no committee data.
- GovInfo and Exa each took about 3.4 seconds for one call.

## What to hand back

Write your results to `scripts/phase0/out/results-<prefix>.md`, one section per scenario, in exactly the template from `docs/SCENARIOS.md`. Under "Requests", give the exact URLs with keys removed. Under "What came back", give counts and one or two real rows, copied from saved responses. For each scenario also give: latency (the slowest call, and any call over 3 seconds), the number of calls, ambiguous name joins, and gaps (what the question needed that no source had).

End the file with a short list headed "Tool design notes". It lists the calls each question needed, which becomes the agent's tool list.

Your final message should be a summary under 300 words: what passed, failed or partly passed, and the two or three findings that most affect the design.
