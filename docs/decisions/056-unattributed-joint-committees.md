# 056. Joint committees FEC files under no candidate are shown apart and never credited to a senator

**Decision.** The committee-money answer now carries a block called `unattributed`: gifts from individuals who list the company as employer, made to joint fundraising committees (FEC designation J, "committees raising money together for one or more candidates") whose own FEC record names no candidate id. The block has its own committees, sums and filing links. It is never added to a senator's figure, never drawn as a line on the map, and never worded as something a senator received. Its label is "Gifts to joint committees FEC links to no member", with the line "FEC files these committees under no candidate, so they are not counted for any senator" (constants `UNATTRIBUTED_LABEL` and `UNATTRIBUTED_NOTE` in `lib/money/channels.ts`).

**Why this came up.** The first live check of the data layer found TEAM CRAMER (C00772228, designation J) holding $50,000 in six gifts from people who list Anthropic as employer, June 2026. FEC files that committee under no candidate, and Sen. Cramer's own committee shows no transfer from it, so our id-based read cannot reach it. At stake: either the money is hidden (a false "no records"), or it is credited to a senator by a name that looks right (a name match, which rule 3 forbids).

**Options.**
- A. Show it apart, attributed to no one. Cost: the board carries a block that is not on any member's row, and a reader has to decide for themselves what it means.
- B. Attribute it by FEC's `affiliated_committee_name` or by the committee's name ("TEAM CRAMER" to Cramer). Cost: breaks rule 3, names never merge on a name match alone; for TEAM CRAMER FEC's affiliated committee name is the word "NONE", so there is not even a name to lean on; a wrong guess puts a record on the wrong senator's row.
- C. Drop it. Cost: $50,000 of filed records for one committee, and similar sums elsewhere, vanish from the answer with no sign they were looked for.

**What we chose and why.** A. Claude (controller ruling), for Tarik to veto. It is the only option that neither hides a filed record nor links two records on a name. The committee is read by FEC's own record, not by any name: each Schedule A row carries its committee's record, and a row is kept only when that record says designation J and lists no candidate id. A committee that is already one of a senator's own (found by candidate id), already shown as a joint committee reached by a transfer (via or shared), or the company's own PAC is left out, so nothing appears twice.

**The query (checked against live OpenFEC on 2026-12-18; the Context7 OpenFEC library, `/websites/api_open_fec_gov_developers`, lists only a few parameters for `schedule_a`, so the live API settled the rest).** `GET /schedules/schedule_a/` with `contributor_employer=<spelling>`, `is_individual=true`, `min_date=<since>`, `two_year_transaction_period=<period>`, `recipient_committee_designation=J`, no committee id, paged by `last_indexes`. Per spelling and period it took 4 pages of 354 rows, plus the empty last page. One spelling is enough for FEC (it matches employers by words), so the live check asks one: 5 calls. The app asks each of the company's three spellings: at most 15 calls, inside the 25 allowed for this read. A failed page makes the whole block "could not check", never an empty list.

**What we gave up.**
- Only J committees are read. Other committees FEC files under no candidate (party committees, the ActBlue conduit, PACs) are not, and they are not "joint committees". Reading them as well needs the Schedule A query for non-candidate committees: 14 pages (1,391 rows) for one spelling, 3 spellings 42 pages, over the 25-call allowance, so it was not done.
- "FEC links it to no member" means the committee's own FEC record lists no candidate id. Many victory funds are filed that way, so the live block is long (87 committees, $2,870,246.79 across them), and it includes funds whose names suggest a candidate. The app does not use those names. A screen should list them, not lead with them.
- The block has a `total` (the sum of its own committees, because the shared result shape needs one). It is not a member figure and not a total across channels, but a screen should not headline it.
- Memo lines and rows without a filing link are not counted; rows without a link are listed apart in `unlinked`.

**How we'll know if this was right.** `node --env-file=<.env.local> scripts/verify-committee-money.mjs` shows TEAM CRAMER C00772228 with $50,000 in 6 rows, each with a filing address, and every member's figure unchanged. If FEC later files a candidate id on a committee in the block, it leaves the block and is read as the member's own by the id.

**What actually happened.**
