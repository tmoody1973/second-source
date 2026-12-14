// B4: a real company with no lobbying and no FEC donations. Every source must return zero; then the answer is "no records found".
import { lda, fec, save, callSummary, calls } from './lib.mjs';
const candidates = process.argv.slice(2);
const base = await lda('filings/?page_size=1'); // unfiltered count: proves client_name is applied
const out = [];
for (const name of candidates) {
  const q = encodeURIComponent(name);
  const f = await lda(`filings/?client_name=${q}&page_size=25`);
  const r = await lda(`registrants/?registrant_name=${q}&page_size=25`);
  const c = await fec(`committees/?q=${q}&per_page=20`);
  const a = await fec(`schedules/schedule_a/?contributor_name=${q}&two_year_transaction_period=2026&per_page=20`);
  const a24 = await fec(`schedules/schedule_a/?contributor_name=${q}&two_year_transaction_period=2024&per_page=20`);
  out.push({ name,
    lda_filings_as_client: { status: f.status, count: f.json?.count, names: [...new Set((f.json?.results || []).map((x) => x.client?.name))].slice(0, 5) },
    lda_registrants: { status: r.status, count: r.json?.count, names: (r.json?.results || []).map((x) => x.name).slice(0, 5) },
    fec_committees: { status: c.status, count: c.json?.pagination?.count, names: (c.json?.results || []).map((x) => x.name).slice(0, 5) },
    fec_receipts_2026: { status: a.status, count: a.json?.pagination?.count, names: [...new Set((a.json?.results || []).map((x) => `${x.contributor_name} (${x.entity_type})`))].slice(0, 5) },
    fec_receipts_2024: { status: a24.status, count: a24.json?.pagination?.count, names: [...new Set((a24.json?.results || []).map((x) => `${x.contributor_name} (${x.entity_type})`))].slice(0, 5) } });
  await new Promise((s) => setTimeout(s, 600));
}
save('rep-b4.json', { unfilteredFilings: base.json?.count, out, calls: callSummary(), slowest: calls.reduce((x, y) => (y.ms > x.ms ? y : x), { ms: 0 }) });
console.log('unfiltered filings', base.json?.count); console.log(JSON.stringify(out, null, 1)); console.log(JSON.stringify(callSummary()));
