// B12 step 3: retry the name search by two-year period (the date-range query timed out), then check
// each still-unmatched item from the recipient side: payee name -> FEC committee -> that committee's Schedule A.
import { readFileSync } from 'node:fs';
import { fec, save, callSummary, calls, OUT } from './lib.mjs';
const prev = JSON.parse(readFileSync(OUT + 'pub-b12-matches.json', 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function fecRetry(path) { for (let i = 0; i < 3; i++) { const r = await fec(path); if (r.status !== 504 && r.status !== 500) return r; await sleep(3000); } return fec(path); }
const words = (s) => new Set(s.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !['FOR', 'THE', 'COMMITTEE', 'FRIENDS', 'INC', 'PAC', 'CONGRESS', 'SENATE', 'AND'].includes(w)));
const overlap = (a, b) => { const A = words(a), B = words(b); let n = 0; for (const w of A) if (B.has(w)) n++; return n; };
const days = (a, b) => Math.abs((new Date(a) - new Date(b)) / 864e5);
const nameRows = {};
for (const name of [...new Set(prev.map((r) => r.lobbyist))]) {
  const r = await fecRetry(`schedules/schedule_a/?contributor_name=${encodeURIComponent(name)}&two_year_transaction_period=2026&per_page=100&sort=-contribution_receipt_date`);
  nameRows[name] = { status: r.status, ms: r.ms, count: r.json?.pagination?.count, rows: (r.json?.results ?? []).map((x) => ({ sub_id: x.sub_id, name: x.contributor_name, city: x.contributor_city, state: x.contributor_state, employer: x.contributor_employer, amount: x.contribution_receipt_amount, date: x.contribution_receipt_date, committee: x.committee?.name, committee_id: x.committee_id, memo: x.memo_text, image: x.pdf_url })) };
}
const out = [];
for (const r of prev) {
  const fr = nameRows[r.lobbyist].rows;
  let cands = fr.filter((x) => Math.abs(x.amount - r.ld203.amount) < 0.01 && days(x.date, r.ld203.date) <= 31 && overlap(x.committee ?? '', r.ld203.payee) >= 1);
  let route = 'name search';
  let payeeLookup = null;
  if (!cands.length) { // recipient side
    const c = await fecRetry(`committees/?q=${encodeURIComponent(r.ld203.payee)}&per_page=10`);
    const comms = (c.json?.results ?? []).map((x) => ({ id: x.committee_id, name: x.name }));
    payeeLookup = { status: c.status, found: comms.length, committees: comms.slice(0, 5) };
    if (comms.length === 1) {
      const last = r.lobbyist.split(',')[0];
      const s = await fecRetry(`schedules/schedule_a/?committee_id=${comms[0].id}&contributor_name=${encodeURIComponent(last)}&two_year_transaction_period=2026&per_page=50`);
      const rows = (s.json?.results ?? []).map((x) => ({ sub_id: x.sub_id, name: x.contributor_name, city: x.contributor_city, state: x.contributor_state, employer: x.contributor_employer, amount: x.contribution_receipt_amount, date: x.contribution_receipt_date, committee: x.committee?.name, image: x.pdf_url }));
      payeeLookup.recipient_rows = rows;
      cands = rows.filter((x) => Math.abs(x.amount - r.ld203.amount) < 0.01 && days(x.date, r.ld203.date) <= 31);
      route = 'recipient committee';
    } else route = comms.length ? 'payee name ambiguous' : 'payee not found in FEC';
  }
  const status = cands.length === 1 ? 'matched' : cands.length > 1 ? 'ambiguous (several FEC rows fit)' : 'unmatched';
  out.push({ ...r, status, route, fec: cands, payee_lookup: payeeLookup, fec_name_search_status: nameRows[r.lobbyist].status, fec_name_search_rows: fr.length });
}
save('pub-b12-fec-schedule-a.json', nameRows);
save('pub-b12-matches.json', out);
console.log('name search', Object.fromEntries(Object.entries(nameRows).map(([k, v]) => [k, `${v.status} rows ${v.rows.length} count ${v.count}`])));
console.log(out.reduce((m, r) => ((m[`${r.status} via ${r.route}`] = (m[`${r.status} via ${r.route}`] ?? 0) + 1), m), {}));
for (const r of out) console.log(`${r.status.padEnd(9)} | ${r.route.padEnd(22)} | ${r.lobbyist} | ${r.ld203.date} $${r.ld203.amount} -> ${r.ld203.payee} || ${r.fec.map((f) => `${f.date} $${f.amount} ${f.committee} [${f.name}, ${f.city} ${f.state}]`).join(' ; ') || (r.payee_lookup ? `payee lookup ${r.payee_lookup.found}: ${r.payee_lookup.committees.map((c) => c.id + ' ' + c.name).join(' / ')}` : '-')}`);
console.log(JSON.stringify(callSummary()));
console.log('slowest', [...calls].sort((a, b) => b.ms - a.ms).slice(0, 3).map((c) => `${c.status} ${c.ms}ms ${c.url.slice(0, 150)}`).join('\n'));
