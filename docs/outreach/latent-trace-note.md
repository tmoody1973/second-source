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

The repository goes public before December 20. If you see anything that misreads the method, or anything you'd rather I credit differently, I'd be glad to hear it.

Thanks for making this open.

Tarik Moody
