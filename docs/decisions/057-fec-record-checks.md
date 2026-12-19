# 057. A solid line from a PAC to a member means one filed Schedule B row, reached by ids

**Decision.** The map's record checker now accepts an FEC (Federal Election Commission) filing as the backing for a "donated to" line between a PAC and a member. The line is solid only when the filing row is one of the PAC's own disbursements (Schedule B, the report of money a committee paid out), names a recipient committee id, FEC files that committee under the member's candidate id, and the row carries an amount and a date. Anything else is dropped with a reason. The line opens the row's own filing image when the stored record has one, otherwise nothing.

**Why this came up.** The committee board draws "PAC gave to member" lines. Product rule 1 says a solid line is one filed record; rule 3 says records join only on a shared identifier, never a name. Many members share last names, and committee names ("THE REED COMMITTEE") are exactly the kind of text that tempts a name match. At stake: a line on the wrong member's box.

**Options.**
1. *Match by ids through FEC's own committee records (chosen).* Cost: the caller must first read the member's committees from FEC, so the check needs that list as an input; a committee FEC files under no candidate can never be reached.
2. *Match the recipient name to the member's name.* Cost: breaks rule 3 and would mis-attribute shared surnames.
3. *Trust the model's or the board's claim and only check the filing exists.* Cost: breaks rule 1; the filing would not show the member end.

**What we chose and why.** Claude chose option 1, following the approved design (Tarik approved the spec). The check takes three inputs from whoever draws the line: the PAC's committee id, the member's roster FEC ids (congress-legislators) and the committees FEC files under those ids (`getCandidateCommittees`, which already applies the A/P/J/D rule of decision 055). It never decides whether the PAC is the company's: that is a near match a person confirms (rule 3, decision 016), so no company-to-PAC line exists. Two kinds of recipient count, and the solid verdict says which (`via`). A campaign, authorized or joint committee that FEC files under the member's candidate id is `via: "candidate"`. A committee the member sponsors, such as a leadership PAC, is `via: "sponsor"`: FEC's record names the member as its sponsor, not as the candidate it is filed under, and it is matched through that sponsor's candidate id (`sponsor_candidate_ids`, which `getCandidateCommittees` copies into `candidate_ids` for such committees). Both are still one filed row matched by ids. The caller must pair the member's bioguide node with that same member's own FEC ids; the check cannot tell if it is handed another member's ids.

**What stays dashed or dropped.** An employee-gift row (Schedule A, the report of money a committee received) is never a PAC-to-member line. A row to a committee FEC files under no candidate, to another member's committee, or filed by a different committee than the stated PAC is dropped. A row with no amount or no date is dropped. Web results never reach this check (rule 2). Unknown sources and lda.gov rules are unchanged: lda.gov filings still cannot back this relationship.

**What we gave up.**
- A gift to a committee FEC files under no candidate (joint committees, victory funds; see decision 056) cannot become a line, however its name reads.
- The two kinds are different things: a leadership PAC is a separate committee the member sponsors, not the member's campaign. Both are drawn as the same solid line, so the board must show the recipient committee's name and use `via` to label it, and must never say the member "received money from" the PAC or the member.
- A member whose FEC ids are missing from the roster gets no solid lines.
- The check trusts the committee list it is handed; a stale list could miss a committee FEC filed later. The list should be read in the same run.
- Only the FEC's own image address is opened; the check does not fetch it.

**How we'll know if this was right.** `tests/unit/map/check-link-fec.test.ts` and `tests/unit/map/record-url.test.ts`, on real recorded Schedule B rows: Warner's committee row is solid for Warner and dropped for Ricketts; a Schedule A row and a committee with no candidate id are dropped. On the live board, every solid PAC line opens an FEC image.

**What actually happened.**
