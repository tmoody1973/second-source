// B12 step 2: Radius Advocacy lobbyists' 2026 LD-203 items vs FEC Schedule A (what the campaigns reported).
import { readFileSync } from 'node:fs';
import { fec, save, callSummary, calls, OUT } from './lib.mjs';
const reports = JSON.parse(readFileSync(OUT + 'pub-b12-ld203.json', 'utf8'))['RADIUS ADVOCACY, LLC'];
const items = reports.flatMap((r) => (r.contribution_items ?? []).map((i) => ({ ...i, filer: r.lobbyist ? `${r.lobbyist.last_name}, ${r.lobbyist.first_name}` : r.registrant.name, filer_city: r.city, filer_state: r.state, report_uuid: r.filing_uuid, report_url: r.filing_document_url })));
const who = (i) => (i.contributor_name?.toUpperCase() === 'SELF' ? i.filer : i.contributor_name);
const words = (s) => new Set(s.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['FOR', 'THE', 'COMMITTEE', 'FRIENDS', 'INC', 'PAC', 'CONGRESS', 'SENATE', 'AND'].includes(w)));
const overlap = (a, b) => { const A = words(a), B = words(b); let n = 0; for (const w of A) if (B.has(w)) n++; return n; };
const days = (a, b) => Math.abs((new Date(a) - new Date(b)) / 864e5);
const fecRows = {};
for (const name of [...new Set(items.map(who))]) {
  const r = await fec(`schedules/schedule_a/?contributor_name=${encodeURIComponent(name)}&min_date=2025-12-01&max_date=2026-08-31&per_page=100&sort=-contribution_receipt_date`);
  fecRows[name] = { status: r.status, ms: r.ms, count: r.json?.pagination?.count, rows: (r.json?.results ?? []).map((x) => ({ sub_id: x.sub_id, name: x.contributor_name, city: x.contributor_city, state: x.contributor_state, zip: x.contributor_zip, employer: x.contributor_employer, occupation: x.contributor_occupation, amount: x.contribution_receipt_amount, date: x.contribution_receipt_date, committee: x.committee?.name, committee_id: x.committee_id, memo: x.memo_text, image: x.pdf_url })) };
}
save('pub-b12-fec-schedule-a.json', fecRows);
const rows = items.map((i) => {
  const name = who(i); const fr = fecRows[name]?.rows ?? [];
  const identities = [...new Set(fr.map((x) => `${x.city}|${x.state}`))];
  const cands = fr.filter((x) => Math.abs(x.amount - Number(i.amount)) < 0.01 && days(x.date, i.date) <= 31 && overlap(x.committee ?? '', i.payee_name) >= 1);
  const status = cands.length === 0 ? 'unmatched' : cands.length === 1 ? 'matched' : 'ambiguous (several FEC rows fit)';
  return { lobbyist: name, ld203: { payee: i.payee_name, honoree: i.honoree_name, amount: Number(i.amount), date: i.date, report_url: i.report_url }, fec_name_search_rows: fr.length, fec_identities_city_state: identities, name_ambiguous: identities.length > 1, status, fec: cands.map((c) => ({ committee: c.committee, amount: c.amount, date: c.date, city: c.city, state: c.state, employer: c.employer, image: c.image, sub_id: c.sub_id })) };
});
save('pub-b12-matches.json', rows);
const tally = rows.reduce((m, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {});
console.log('items', rows.length, tally, 'items whose FEC name search spans >1 city/state', rows.filter((r) => r.name_ambiguous).length);
for (const r of rows) console.log(`${r.status.padEnd(10)} | ${r.lobbyist} | ${r.ld203.date} $${r.ld203.amount} -> ${r.ld203.payee} || FEC: ${r.fec.map((f) => `${f.date} $${f.amount} ${f.committee} (${f.city} ${f.state})`).join(' ; ') || '-'} || name rows ${r.fec_name_search_rows}, identities ${r.fec_identities_city_state.length}`);
console.log(JSON.stringify(callSummary()));
console.log('slowest', [...calls].sort((a, b) => b.ms - a.ms).slice(0, 3).map((c) => `${c.status} ${c.ms}ms ${c.url.slice(0, 170)}`).join('\n'));
