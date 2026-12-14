# 004: Repair broken screen code with OpenUI Autofix, and only when it breaks

Date: December 14, 2026

**Decision.** The agent calls its model through Vercel AI Gateway with our own copy of the OpenUI instructions. When OpenUI's renderer reports that a reply is broken, that one reply goes to OpenUI's Autofix API for repair. Working replies never leave our stack.

**Why this came up.** Models sometimes write invalid OpenUI Lang, and a large map makes that more likely. The PRD listed "OpenUI Cloud" as an optional repair service. Its current form, OpenUI Gateway, builds its own instructions and turns off edit mode, which decision 001 needs for map replies.

**Options.**
- **A. Our model and instructions, Autofix on failure.** Keeps edit mode and eve's normal model setup. Costs one more failure path to build and test, and $0.02 per repair (valid replies are free).
- **B. OpenUI Gateway for every reply.** Repair built in. Breaks decision 001 for map replies, sends every reply to Thesys, and replaces eve's model setup with a custom one.
- **C. No repair.** The parser drops broken lines and the model retries. Nothing leaves our stack, but a broken reply leaves a half-built screen on view while the model redoes it.

**What we chose and why.** A, chosen by Tarik on Claude's recommendation.

**What we gave up.** A broken reply sends its text, including the record data on that screen, to Thesys. Their free plan says request data may be used for training. Records are public, but a person's question can reveal an unpublished story, so the about screen must say this. We also depend on a second outside service for the repair path.

**How we'll know if this was right.**
- Phase 0 check A11: the key works on Autofix, and one repair's time is measured.
- In testing, a deliberately broken reply is repaired and renders without a visible stall.
- The count of replies sent to Autofix stays a small share of all replies.

**What actually happened.**

