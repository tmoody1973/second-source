// B9 step 2: classify client->PAC name joins, then PAC disbursements to Judiciary members' campaign committees.
import { readFileSync } from 'node:fs';
import { fec, save, callSummary, calls, OUT } from './lib.mjs';
const search = JSON.parse(readFileSync(OUT + 'pub-b9-pac-search.json', 'utf8'));
const members = JSON.parse(readFileSync(OUT + 'pub-b9-ssju-members.json', 'utf8'));
const norm = (s) => s.toUpperCase().replace(/[.,&()'-]/g, ' ').replace(/\s+/g, ' ').trim();
const plausible = (q, results) => results.filter((r) => norm(r.name).includes(norm(q)));
// one row per distinct client name (several client IDs can share a name)
const byName = new Map();
for (const s of search) { const e = byName.get(s.client) ?? { ...s, client_ids: [] }; e.client_ids.push(s.client_id); byName.set(s.client, e); }
const joins = [];
for (const s of byName.values()) {
  let p = plausible(s.q, s.results); let pass = 1; let q = s.q; let raw = s.results.length;
  if (p.length === 0) { // pass 2: first word only, as a person typing a brand would
    q = s.q.split(' ')[0];
    if (q.length >= 3) {
      const r = await fec(`committees/?q=${encodeURIComponent(q)}&per_page=50&committee_type=Q&committee_type=N&cycle=2026`);
      const res = (r.json?.results ?? []).map((c) => ({ id: c.committee_id, name: c.name, type: c.committee_type, designation: c.designation, org: c.organization_type }));
      p = res.filter((c) => new RegExp(`\\b${q.replace(/[^A-Z0-9]/g, '')}\\b`).test(norm(c.name))); pass = 2; raw = res.length;
    }
  }
  const status = p.length === 0 ? 'none found' : p.length === 1 ? 'single name match (unconfirmed)' : 'ambiguous';
  joins.push({ client: s.client, client_ids: s.client_ids, pass, query: q, raw_results: raw, plausible: p, status });
}
save('pub-b9-joins.json', joins);
const counts = joins.reduce((m, j) => ((m[j.status] = (m[j.status] ?? 0) + 1), m), {});
console.log('join status by distinct client name:', counts);
for (const j of joins.filter((x) => x.status !== 'none found')) console.log(`${j.status} | ${j.client} [pass ${j.pass} q=${j.query}] -> ${j.plausible.slice(0, 8).map((p) => `${p.id} ${p.name}`).join(' | ')}${j.plausible.length > 8 ? ` (+${j.plausible.length - 8})` : ''}`);
// Disbursements from single-match PACs to Judiciary members' principal committees, 2025-2026.
const recips = members.flatMap((m) => m.committees.filter((c) => c.designation === 'P').map((c) => ({ id: c.id, member: m.name })));
const recipIds = [...new Set(recips.map((r) => r.id))];
const pacs = [...new Map(joins.filter((j) => j.status === 'single name match (unconfirmed)').map((j) => [j.plausible[0].id, { ...j.plausible[0], client: j.client }])).values()];
const rq = recipIds.map((id) => `recipient_committee_id=${id}`).join('&');
const disb = [];
for (const p of pacs) {
  let url = `schedules/schedule_b/?committee_id=${p.id}&${rq}&two_year_transaction_period=2026&per_page=100&sort=-disbursement_date`;
  let r = await fec(url); let rows = r.json?.results ?? [];
  // keyset paging
  while (r.json?.pagination?.last_indexes && rows.length < (r.json.pagination.count ?? 0)) {
    const li = r.json.pagination.last_indexes;
    r = await fec(`${url}&last_index=${li.last_index}&last_disbursement_date=${li.last_disbursement_date}`);
    if (!r.json?.results?.length) break; rows = rows.concat(r.json.results);
  }
  disb.push({ pac: p, count: r.json?.pagination?.count ?? rows.length, rows: rows.map((d) => ({ sub_id: d.sub_id, date: d.disbursement_date, amount: d.disbursement_amount, recipient: d.recipient_name, recipient_committee_id: d.recipient_committee_id, memo: d.memo_code, desc: d.disbursement_description, image: d.pdf_url, filing: d.file_number, amendment: d.amendment_indicator })) });
}
// filter check: same call without the recipient filter for the first PAC
if (pacs[0]) { const u = await fec(`schedules/schedule_b/?committee_id=${pacs[0].id}&two_year_transaction_period=2026&per_page=1`); console.log('filter check', pacs[0].id, 'unfiltered count', u.json?.pagination?.count, 'filtered', disb[0].count); }
save('pub-b9-disbursements.json', disb);
const totals = members.map((m) => {
  const ids = new Set(m.committees.filter((c) => c.designation === 'P').map((c) => c.id));
  const rows = disb.flatMap((d) => d.rows.filter((x) => ids.has(x.recipient_committee_id) && x.memo !== 'X').map((x) => ({ ...x, pac: d.pac.name, client: d.pac.client })));
  return { member: m.name, party: m.party, bioguide: m.bioguide, has_fec_id: m.fec_ids.length > 0, total: rows.reduce((a, x) => a + x.amount, 0), n: rows.length, pacs: [...new Set(rows.map((x) => x.pac))].length, rows };
}).sort((a, b) => a.total - b.total);
save('pub-b9-ranking.json', totals);
for (const t of totals) console.log(`${t.member} (${t.party}) $${t.total} in ${t.n} disbursements from ${t.pacs} PACs${t.has_fec_id ? '' : ' [NO FEC ID]'}`);
console.log(JSON.stringify(callSummary()));
console.log('slowest', calls.sort((a, b) => b.ms - a.ms).slice(0, 3).map((c) => `${c.ms}ms ${c.url}`).join('\n'));
