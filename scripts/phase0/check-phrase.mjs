// Unquoted words are ORed by lda.gov; quoted text is a phrase. How much does it change the counts?
import { lda } from './lib.mjs';
const q = (s) => encodeURIComponent(s);
for (const [label, term] of [['unquoted', 'artificial intelligence'], ['quoted', '"artificial intelligence"'], ['quoted OR AI', '"artificial intelligence" OR "AI"']]) {
  for (const extra of ['', '&filing_type=RR']) {
    const r = await lda(`filings/?filing_year=2026&filing_specific_lobbying_issues=${q(term)}${extra}&page_size=1&ordering=dt_posted`);
    console.log(`${label.padEnd(13)} ${extra || '(all types)'}: ${r.status} count=${r.json?.count}`);
  }
}
