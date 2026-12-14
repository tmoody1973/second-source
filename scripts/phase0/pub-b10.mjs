// B10: complete records profile for ASCAP: lda.gov client records and filings, LD-203 mentions, FEC committees.
import { lda, ldaAll, fec, save, callSummary, calls } from './lib.mjs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = { clients: {}, filings: {}, ld203: {}, fec: {} };
for (const q of ['ASCAP', 'American+Society+of+Composers']) {
  const r = await ldaAll(`clients/?client_name=${q}&page_size=25`);
  out.clients[q] = r.rows; await sleep(520);
}
const clientIds = [...new Set(Object.values(out.clients).flat().map((c) => c.id))];
for (const id of clientIds) out.filings[id] = (await ldaAll(`filings/?client_id=${id}&page_size=25&ordering=dt_posted`)).rows;
// in-house: ASCAP as its own registrant
out.registrants = (await ldaAll(`registrants/?registrant_name=American+Society+of+Composers&page_size=25`)).rows;
out.registrants_ascap = (await ldaAll(`registrants/?registrant_name=ASCAP&page_size=25`)).rows;
for (const [k, q] of [['payee ASCAP', 'contribution_payee=ASCAP'], ['payee full', 'contribution_payee=American+Society+of+Composers'], ['honoree ASCAP', 'contribution_honoree=ASCAP'], ['honoree full', 'contribution_honoree=American+Society+of+Composers'], ['contributor ASCAP', 'contribution_contributor=ASCAP']]) {
  const r = await ldaAll(`contributions/?${q}&page_size=25`, 40); out.ld203[k] = { n: r.rows.length, truncated: r.truncated, rows: r.rows };
}
for (const q of ['ASCAP', 'American Society of Composers', 'Composers Authors']) {
  const r = await fec(`committees/?q=${encodeURIComponent(q)}&per_page=50`); out.fec[q] = r.json?.results?.map((c) => ({ id: c.committee_id, name: c.name, type: c.committee_type, designation: c.designation, cycles: c.cycles })) ?? [];
}
const emp = await fec(`schedules/schedule_a/?contributor_employer=ASCAP&two_year_transaction_period=2026&per_page=5&sort=-contribution_receipt_date`);
out.fec.employer_ascap_2026 = { count: emp.json?.pagination?.count, sample: emp.json?.results?.map((r) => ({ name: r.contributor_name, employer: r.contributor_employer, occupation: r.contributor_occupation, amount: r.contribution_receipt_amount, date: r.contribution_receipt_date, committee: r.committee?.name })) };
save('pub-b10-ascap.json', out);
console.log('clients', Object.fromEntries(Object.entries(out.clients).map(([k, v]) => [k, v.map((c) => `${c.id} ${c.name} via ${c.registrant?.name}`)])));
for (const [id, fs] of Object.entries(out.filings)) console.log(id, fs.length, 'filings', fs.map((f) => `${f.filing_year} ${f.filing_type} ${f.income ?? f.expenses ?? '-'} ${f.registrant.name}`).join(' ; '));
console.log('registrants', out.registrants.map((r) => r.name), out.registrants_ascap.map((r) => r.name));
console.log('ld203', Object.fromEntries(Object.entries(out.ld203).map(([k, v]) => [k, `${v.n}${v.truncated ? '+' : ''}`])));
console.log('fec', JSON.stringify(out.fec, null, 1).slice(0, 3000));
console.log(JSON.stringify(callSummary()));
console.log('slowest', [...calls].sort((a, b) => b.ms - a.ms).slice(0, 3).map((c) => `${c.ms}ms ${c.url}`).join('\n'));
