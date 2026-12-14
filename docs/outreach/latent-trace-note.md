# Draft note to Latent Trace

To: info@latentrace.org
Subject: Second Source, a buildathon entry built on your lobbying screens

Status: DRAFT for Tarik to edit and send. Not sent.

---

Hello,

I'm building Second Source, an entry for Burn The Chat, the OpenUI buildathon (entries close December 20, 2026). It's a map-first tool for following money in politics: you type a name, a bill or a question, and a map grows where every solid line is one filed public record you can open.

It leans on your toolkit's method, and I wanted you to hear about it from me before it goes public:

- The six lobbying screens in `wt/sources/lda/lda_hunts.py`, and the filing flattener in `lda_parse.py`, are ported to TypeScript. The ported files keep the Apache-2.0 notice and say they were changed. Your own test cases are used to check that the port gives the same leads.
- Every lead opens with the kill checks from your pattern library, and a lead ends as "holds" or "dropped".
- The evidence tiers (ground truth, corroborated, tentative, lead) come from your graph format.
- The README and the app's about screen credit Latent Trace by name. I'm not using your mark.

One thing the port turned up that you may want to know about. In `boilerplate()` (around lines 248 to 255 of `lda_hunts.py`, at commit 622899b), `regs` is filled by looping over `filings_set`, which is a set of uuid strings. When two registrants tie on the top count, `regs.most_common(1)` returns whichever was counted first, and that order depends on Python's per-process hash seed. So the `top_registrant` name on a tied phrase can change from one run to the next. The counts and the share are unaffected. In the run I checked against (2026 filings quoting "artificial intelligence"), 44 of the 1,371 boilerplate rows had a tie at the top, and 24 of them came out with a different name under a different seed. Looping over `sorted(filings_set)`, or breaking ties by name, would make it repeatable. In Second Source I break ties by name and list the other tied registrants alongside, so the screen says "tied" rather than naming one firm as the top.

A second one, in `slips()`: `_base_type` (around line 276) finds what an amendment amends by dropping the trailing "A", which works for RA, MA and YA but turns "1A" into "1". The originals are typed "Q1" to "Q4", so a quarterly amendment never finds its original. lda.gov's filing-type list names 1A "1st Quarter - Amendment" and Q1 "1st Quarter - Report". In the same run, 74 quarterly amendments (34 1A, 27 2A, 13 3A) were never compared with their originals, which is why the run had no amendment rows. Mapping a leading digit to "Q" plus that digit would pair them. In Second Source the slips screen pairs them, with a switch that keeps your original behaviour so I can still check the port against your results.

The repository goes public before December 20. If you see anything that misreads the method, or anything you'd rather I credit differently, I'd be glad to hear it.

Thanks for making this open.

Tarik Moody
