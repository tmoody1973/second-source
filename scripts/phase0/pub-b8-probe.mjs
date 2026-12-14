// B8 probe: which phrase forms does lda.gov's text search match? Compare API counts.
import { lda, callSummary } from './lib.mjs';
const qs = ['%22NO+FAKES%22', '%22S.+1367%22', '%22S.1367%22', '%22S+1367%22', '1367', '%22S.+4591%22', '%22H.R.+2794%22', '%22H.R.+8915%22', '%22NO+FAKES+Act%22', 'NOFAKES'];
const out = {};
for (const y of [2025, 2026]) for (const q of qs) {
  const r = await lda(`filings/?filing_year=${y}&filing_specific_lobbying_issues=${q}&page_size=1`);
  out[`${y} ${q}`] = r.json?.count; await new Promise((s) => setTimeout(s, 520));
}
const r = await lda(`filings/?filing_year=2026&page_size=1`); out['2026 unfiltered'] = r.json?.count;
console.log(out); console.log(JSON.stringify(callSummary()));
