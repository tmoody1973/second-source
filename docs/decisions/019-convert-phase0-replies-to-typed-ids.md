# 019: The map names every box by its filed id; the Phase 0 model replies are converted once to that form for tests

Date: December 14, 2026. Builds on decisions 001 and 017, and product rule 3.

**Decision.** In Phase 1, every box on the map is named by the filed identifier it stands for, such as `client:146969` (a client id from lda.gov) or `registrant:400599826`. The model replies recorded in Phase 0 named boxes with nicknames the model made up ("dla", "fanuc") and cited bare filing numbers. Rather than re-record them, a committed script converts each one into the Phase 1 form, looking up every nickname's filed id in the filing the reply cites. The tests in Tasks 11, 12, 17 and 18 run on the converted replies. The real Phase 1 form is first exercised against a live model in Task 20.

**Why this came up.** The plan assumed the Phase 0 replies already used filed ids. They do not: the Phase 0 prompt asked for short local names. The code that decides whether a line is solid needs to know which client, firm or lobbyist each end of a line is, and rule 3 (names never merge on a name match alone) only holds if a box's identity is a filed id. If we got this wrong, either the tests would check a format the app never sees, or the map would identify boxes by names.

**Options.**
- **A. Keep filed ids; convert the Phase 0 replies once with a script.** The tests keep the real order and line breaks of what a model streamed. Cost: the converted replies are not raw model output, so the exact Phase 1 format is not tested against a live model until Task 20; and the conversion table (which nickname is which id) is our own reading of the filings.
- **B. Re-record the replies with the Phase 1 prompt.** Raw model output in the right form. Cost: the Phase 1 prompt does not exist until Task 15, so Tasks 11 to 14 would wait; and it spends money on model calls now.
- **C. Let the model keep nicknames and have the server translate them.** Matches what models wrote in Phase 0. Cost: a box's identity would depend on a translation step guessing from labels or citations, which is the kind of name-based matching rule 3 forbids.

**What we chose and why.** A, Claude's call during the build, for Tarik to confirm. It keeps rule 3 enforceable in the map's own data and does not block the build on the prompt. The script refuses to guess: any nickname it cannot trace to a filed id stops it with a list.

Three details settled while converting:
- **Lobbyists.** The Phase 0 record cache kept lobbyist names only, but the full lda.gov filings carry lobbyist ids, so the tests use the full filings, and a lobbyist box gets its id only when exactly one lobbyist of that name is on the cited filings.
- **A new relationship, "lists as lobbyist".** A filing lists a lobbyist under a firm or a client. None of the existing words fits, and "hired" would state something the filing does not say (rule 4).
- **Leads the model drew are dropped.** Sonnet's first answer drew its own lead box ("Shared lobbyists at DLA Piper"). Rule 6 says every lead opens with what could rule it out, and only the hunts raise leads with their checks, so the converter drops model-drawn leads and lists what it dropped. How the live stream treats them is settled in a later task.

**What we gave up.** Proof, before Task 20, that a live model writes the Phase 1 form correctly. If it does not, the prompt (Task 15) or the parser has to change late.

**How we'll know if this was right.**
- The conversion script runs with no unresolved nicknames on every reply the tests use, and its output matches the committed files byte for byte.
- In Task 20, a live first answer in the Phase 1 form parses, and every solid line it draws opens the filing behind it.

**What actually happened.**
