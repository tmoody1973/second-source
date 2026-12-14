# 002: Port the six lobbying screens to TypeScript instead of running a Python worker

Date: December 14, 2026

**Decision.** The Latent Trace toolkit's six lobbying screens (`wt/sources/lda/lda_hunts.py`) and the code that flattens filings for them (`lda_parse.py`) are rewritten in TypeScript and run inside the app. The real Python runs only as an answer key in tests.

**Why this came up.** The app's agent is TypeScript, and the toolkit is Python. Something had to bridge them. Getting this wrong means either a fragile extra server during judging, or a port that quietly gives different answers from the method it credits.

**Options.**
- **A. Port to TypeScript.** One language, no extra server, no network hop on each check. Costs about 600 lines to port, and keeping in step if Latent Trace changes its screens.
- **B. Python worker on the Hetzner server.** Their code, unchanged. Costs another service to keep alive and secure, a network call per check, and installing software on a box treated as production. Linux support is untested by the toolkit.
- **C. Python in a Vercel sandbox.** No server to look after. Costs a start-up delay on each run, which works against checks that run on tap and presentation mode's one-second taps.

**What we chose and why.** A, chosen by Tarik on Claude's recommendation. The screens use only Python's built-in library and are deterministic, meaning the same filings always give the same leads, so a port can be proven identical by comparing outputs row by row.

**What we gave up.** We no longer get toolkit updates for free; a change upstream needs a matching change here. A subtle difference in maths (rounding, medians, sorting ties) could make our leads differ from theirs without anyone noticing, unless the parity tests catch it.

**How we'll know if this was right.**
- The toolkit's own test cases, turned into saved inputs and expected outputs, pass against the TypeScript port.
- In Phase 0, the real Python and the port run on the same live lda.gov filings and produce identical lead rows.
- The ported files carry the Apache-2.0 notice and a line saying they were changed.

**What actually happened.**

