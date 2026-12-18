# 054. The FEC limiter keeps two limits at once: 60 calls a minute and 1,000 an hour

**Decision.** Every call the app makes to OpenFEC (the Federal Election Commission's public data service) waits until two allowances both have room: 60 calls in any minute and 1,000 calls in any hour. Each allowance is a "token bucket" (a counter that refills at a steady rate and is spent one token per call). The code is `LIMITS` and `takeToken` in `lib/sources/http.ts`. lda.gov keeps its single allowance of 120 a minute.

**Why this came up.** The committee-money work (decision 053) needed more FEC calls in a row than anything before it, and the first live run answered with this header on every response: `X-RateLimit-Limit: 60`, with `X-RateLimit-Remaining` back to 59 a minute later (checked 2026-12-18 on the key in `.env.local`). The limiter had been set to 1,000 an hour, so the first change was to 60 a minute. The reviewer pointed out that this dropped the hourly guard: api.data.gov (the gateway in front of OpenFEC) documents 1,000 an hour for a standard key, the production key on Vercel may be a different key from the one we checked, and an hourly 429 (the "too many requests" answer) usually asks for a wait longer than the 60 seconds a page will hold for, so those reads would show "could not check" until the hour rolled over. What was at stake: either panels that stall for no reason, or panels that say "could not check" for an hour.

**Options.**
- A. 60 a minute only. Matches the one header we saw. Cost: nothing stops a busy hour from passing 1,000, which a standard key would refuse.
- B. 1,000 an hour only (the old setting). Cost: a burst of more than 60 calls inside a minute gets 429s from a key like ours.
- C. Both at once: a call waits for whichever is empty. Cost: a little more code, and on a key with a higher tier (an upgraded key allows 7,200 an hour) the hourly allowance holds us below what the key could do.
- D. Read `X-RateLimit-Limit` and `X-RateLimit-Remaining` from each answer and follow them. Cost: more code, and the header shows one window only, so it still would not reveal an hourly cap.

**What we chose and why.** C, as the fix brief ruled (Tarik's review, Claude's build). It is safe under either reading of the key's limits, and it keeps the existing wait and 429 handling unchanged: a 429 still pauses every request to that source and is retried twice. The test in `tests/unit/sources/http.test.ts` runs 1,500 calls on a fake clock: the 61st call in a minute waits about a second, and once the hourly allowance runs dry near the 1,360th call each call waits about 3.6 seconds.

**What we gave up.**
- With a key on a higher tier, sustained use is held to 1,000 an hour although the key would allow more. Raising the number is a one-line change once the production key's headers are read.
- Both allowances are per process. On Vercel several instances each keep their own, so neither number is enforced across them; the 429 handling is the real guard there.
- The headers were read on the development key only. The production key has not been checked.

**How we'll know if this was right.** Read the `X-RateLimit-Limit` header once from a call made with the production key. If it says 60 and FEC never sends a 429 with a wait longer than an hour's remainder, this setting holds. If production logs show "could not check" with reason `rate_limited` on FEC reads, compare the times against the two allowances to see which one the key actually enforces.

**What actually happened.**
