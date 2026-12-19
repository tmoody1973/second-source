# 018: The slips hunt pairs a quarterly amendment with the report it corrects, unlike the Latent Trace original

Date: December 14, 2026. Builds on decision 012 (porting the Latent Trace hunts).

**Decision.** In our copy of the slips hunt, an amendment of type 1A, 2A, 3A or 4A is compared with the Q1, Q2, Q3 or Q4 report it corrects, and the hunt says what changed ("income 110000 -> 30000"). A "match the original" mode keeps Latent Trace's behaviour so the parity test against their answer key still passes exactly.

**Why this came up.** While porting, the builder found that the original works out what an amendment corrects by dropping its trailing "A". That works for RA (registration amendment, corrects RR), but turns "1A" into "1", which never equals "Q1". lda.gov's own filing-type list names 1A "1st Quarter - Amendment" and Q1 "1st Quarter - Report", so they belong together. In the 2026 filings that quote "artificial intelligence", 74 quarterly amendments (34 1A, 27 2A, 13 3A) are never compared with their originals; only the 4 registration amendments are. That is why the answer key has no amendment results. The demo's Radius case is exactly such an amendment (a Q1 report of $110,000 corrected to $30,000), so without a fix the hunt never raises it as a lead.

**Options.**
- **A. Fix it in our copy, keep an original-behaviour mode for the parity test.** The amendment lead appears, including the demo's. Cost: our slips list differs from Latent Trace's published results, and we carry one switch. (Estimated at up to 74 extra rows; the run gave 7, because the hunt only covers firms with 10 or more filings and an amendment needs its original in the same data. One of the 7 is Radius, "income 110000.00 -> 30000.00"; the other 6 changed nothing in income, expenses or activity count.)
- **B. Leave it as the original has it.** Exact match with Latent Trace's results. Cost: no quarterly amendment is ever raised as a lead; a reporter has to notice the change on their own.

**What we chose and why.** A, Tarik's call. A changed figure on an amended filing is a record a reporter wants put in front of them, and it is the centre of the demo story. The original-behaviour mode keeps the proof that the rest of the port is faithful.

**What we gave up.** Byte-for-byte agreement with Latent Trace's slips output on amendments. Anyone comparing our results with theirs will see extra amendment rows and needs this note to know why.

**How we'll know if this was right.**
- The parity test, run in original-behaviour mode, still matches all 193 rows of `slips.csv`.
- In the default mode, a 1A filing paired with its Q1 report produces one amendment row naming the changed fields, and a test pins that.
- On the demo data, the Radius Q1 amendment appears as a slips lead whose detail shows the income change.

**What actually happened.**
