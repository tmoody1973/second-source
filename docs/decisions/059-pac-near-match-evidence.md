# 059. The "is this PAC the company's?" question shows what two filings say, and a person still answers

Date: December 18, 2026. Builds on decision 016 (a person confirms every company-to-PAC link). Code: `lib/money/pac-evidence.ts`.

**Decision.** Beside the yes and no buttons, the app shows what two independent filings say about one candidate PAC, graded by how many of them name it. The grade never draws a line, never links the company to the PAC, and never stores a PAC id on the company. Only the person's answer does that (a later task).

**Why this came up.** No record ties a company to its PAC by a shared ID, so any link comes from comparing names. Rule 3 says a name match alone cannot merge two records. If the app got this wrong silently, a stranger's PAC could be shown as the company's money. A person needs the filings in front of them to judge.

**The two filings.**
- FEC's own record for the committee. Its field is `affiliated_committee_name` (FEC's label: "affiliated committee or connected organization"). The API has no field called "connected organization", so the code uses the real name. Read live on 2026-12-18 for C00946111: "ANTHROPIC PBC".
- The company's own LD-203 reports (the lobbying contribution reports the company files itself, on lda.gov). They carry a `pacs` list: plain text names as the filer typed them, no FEC id. Read live on 2026-12-18: the 2026 mid-year report lists "Anthropic PBC Political Action Committee (AnthroPAC)"; the two 2025 reports list none.

Comparing these names (the company's name family against FEC's affiliated name; the listed PAC against the committee's name) is itself a name match. That is exactly why the result is evidence for a person and not a link.

**What each grade shows beside the buttons.** Wording uses records and dates only. The app never says "Anthropic's PAC" as a fact before a person confirms.
- **Two filings agree.** "FEC lists this committee as affiliated with ANTHROPIC PBC (FEC record, read 2026-12-18). The company's own lobbying contribution report filed 2026-07-30 lists 'Anthropic PBC Political Action Committee (AnthroPAC)' (opens the report)." Both filings open. Then "Is this PAC Anthropic's?" yes / no.
- **One filing.** The same sentence for the filing that names it, plus: "The other record does not name it." (FEC's record names no affiliated committee, or the company's reports list no PAC by this name.) Then yes / no.
- **Name only.** "Neither FEC's record nor the company's own lobbying contribution reports name this committee for the company. Only its own name resembles the company's." Then yes / no, and the buttons carry no extra weight.
- **Could not read a source.** The unread source is named: "Could not read FEC's record" or "Could not read the company's lobbying contribution reports". It is never shown as "does not name it". If nothing else names the committee, no grade is shown ("not graded"), only what was read.

An LD-203 list entry is "a filing that lists it", not "an owner": the filer states it controls the listed PAC. FEC's field says "affiliated", never "owned by".

**Options.**
- **A. Evidence with a grade; a person confirms every time (chosen).** Costs one tap per company.
- **B. Draw a dashed company-to-PAC line when two filings agree.** Fewer taps, but the app would present its own name comparison as a link.
- **C. No grade, just show the two filings.** Simplest, but a person has to work out how strong the case is.

**What we chose and why.** A. Decided by Claude as controller, following decision 016; Tarik can veto. The grade counts how many independent filings point at the same company, not how strong the link is.

**What we gave up.** An LD-203 `pacs` entry that spells the PAC differently from FEC (an abbreviation, a renamed fund) is not counted and the grade falls. A company that files its LD-203 through a lobbying firm has no own reports, so only FEC can speak. Reports are not collapsed for amendments (an organization's report has no lobbyist id to group on), so an amended report and its original both appear.

**How we'll know if this was right.** For each company, open the two filings behind a "two filings" grade and confirm they name the same PAC. Phase 0 found the two never contradicted each other on 58 names. The check is wrong if a "name only" grade turns out to be the company's PAC with a filed record we missed.

**What actually happened.**
