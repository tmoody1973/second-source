// Which bill numbers appear most in 2026 AI lobbying filings' specific-issue text?
import { ldaAll, save, callSummary } from './lib.mjs';
const { rows, pages, truncated } = await ldaAll('filings/?filing_year=2026&filing_specific_lobbying_issues=artificial+intelligence&page_size=25');
save('ai-filings-2026.json', rows);
const counts = {};
const re = /\b(H\.?\s?R\.?|S\.)\s?(\d{1,5})\b/g;
for (const f of rows) {
  const bills = new Set();
  for (const a of f.lobbying_activities ?? []) for (const m of (a.description ?? '').matchAll(re)) bills.add(`${m[1].replace(/[\s.]/g, '').toUpperCase()} ${m[2]}`);
  for (const b of bills) counts[b] = (counts[b] ?? 0) + 1;
}
const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 15);
console.log(`filings ${rows.length} over ${pages} pages${truncated ? ' (TRUNCATED)' : ''}`);
console.log(top.map(([b, n]) => `${b}: ${n} filings`).join('\n'));
console.log(JSON.stringify(callSummary()));
