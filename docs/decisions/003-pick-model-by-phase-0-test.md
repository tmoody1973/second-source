# 003: Pick the model by a three-model test in Phase 0

Date: December 14, 2026

**Decision.** Before choosing a model, Phase 0 sends the same five requests to three models through Vercel AI Gateway and picks on measured results, possibly one model for first answers and a faster one for taps.

**Why this came up.** The model writes every screen. OpenUI publishes token counts by format but nothing on which model writes OpenUI Lang most reliably. A model that breaks the parser, or names a record that does not exist, damages the product; one that is slow on taps makes the demo feel dead.

**Options.**
- **A. Test three models:** `anthropic/claude-sonnet-5.5`, `openai/gpt-6-luna-fast` (eve's default) and `google/gemini-3.8-flash`. Costs a throwaway script and a few dollars of credit (an estimate; prices not checked).
- **B. Pick Claude Sonnet 5.5 now.** No test work, but the choice rests on a guess and speed problems surface late.
- **C. Test two models, as the PRD first said.** Saves little and drops the option most likely to be fastest.

**What we chose and why.** A, chosen by Tarik on Claude's recommendation.

**What we gave up.** A little Phase 0 time and credit. Five requests is a small sample, so a close result may still be a judgement call.

**How we'll know if this was right.** The test reports, for each model: how often output fails OpenUI's parser, seconds to the first line on screen, total seconds, cost per reply, and whether any reply named a record ID that is not in the cache. The chosen model wins on those numbers, and the demo's taps feel live.

**What actually happened.**

