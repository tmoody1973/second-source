# 005: Senate roll-call votes come from senate.gov's own vote files

Date: December 14, 2026

**Decision.** Senate votes are read from the Senate's published XML vote files, and each senator in them is matched to their Congress.gov and FEC records through the congress-legislators dataset, using the Senate's own member ID.

**Why this came up.** Congress.gov's service has House roll-call votes but no Senate ones, so bill timelines and member screens would have been House-only. Matching senators to other records by name would break the rule that names never merge on a name match alone.

**What we checked (December 14, 2026).**
- `api.congress.gov/v3/senate-vote` returns 404. `house-vote` works.
- `senate.gov/legislative/LIS/roll_call_lists/vote_menu_119_2.xml` lists 2026's votes, latest 00306 on December 11.
- Each vote file lists every senator's vote with an `lis_member_id`, for example S428.
- `congress-legislators` (`legislators-current.json`) carries the LIS ID for all 100 current senators, alongside their bioguide ID and FEC candidate IDs.

**Options.**
- **A. senate.gov files plus the congress-legislators ID crosswalk.** Complete Senate coverage, joined on official IDs. Costs a second parser (XML) and a dependency on a volunteer-maintained dataset for the crosswalk.
- **B. Label vote data "House only".** No extra work, but bills and senators, central to the AI-bill demo, show no votes.

**What we chose and why.** A, Claude's call after checking the live sources; Tarik can overrule. It is the only route that covers the Senate and keeps every join on a shared identifier.

**What we gave up.** The crosswalk is maintained by volunteers, not by Congress; a new senator could be missing for a while. senate.gov has no formal API and could change its file layout.

**How we'll know if this was right.** Every senator in a 2026 vote file resolves to exactly one bioguide ID. A senator who does not resolve is shown as unmatched, never guessed.

**Bonus.** The same dataset gives each member's FEC candidate IDs, so member-to-donation joins also run on an official ID.

**What actually happened.**

