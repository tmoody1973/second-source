// B9 step 2 (revised): same stop-words on both sides of the name join; distinctive-word second pass; net of voids.
import { readFileSync } from 'node:fs';
import { fec, save, callSummary, calls, OUT } from './lib.mjs';
const search = JSON.parse(readFileSync(OUT + 'pub-b9-pac-search.json', 'utf8'));
const members = JSON.parse(readFileSync(OUT + 'pub-b9-ssju-members.json', 'utf8'));
const STOP = /\b(INC|INCORPORATED|LLC|L L C|LP|LLP|CORP|CORPORATION|CO|COMPANY|THE|AND VARIOUS SUBSIDIARIES|AND ITS SUBSIDIARIES|HOLDINGS|USA|U S A|OF THE U S A|ASSN|ASSOCIATION|OF|AND|FOR)\b/g;
const core = (s) => ` ${s.toUpperCase().replace(/\(.*?\)/g, ' ').replace(/[.,&'"-]/g, ' ').replace(/\s+/g, ' ').replace(STOP, ' ').replace(/\s+/g, ' ').trim()} `;
const GENERIC = new Set(['AMERICAN', 'NATIONAL', 'INTERNATIONAL', 'UNITED', 'STATES', 'DIGITAL', 'INTERNET', 'COUNCIL', 'CAPITOL', 'CONSERVATIVES', 'COMPUTER', 'SOFTWARE', 'INDEPENDENT', 'ELECTRONIC', 'DEPARTMENT', 'RECORDING', 'MAJOR', 'CHAMBER', 'BROADCAST', 'ENTERTAINMENT', 'GROUP', 'MEDIA', 'WORKS']);
const byName = new Map();
for (const s of search) { const e = byName.get(s.client) ?? { ...s, client_ids: [] }; e.client_ids.push(s.client_id); byName.set(s.client, e); }
const joins = [];
for (const s of byName.values()) {
  const c = core(s.client);
  let p = s.results.filter((r) => core(r.name).includes(c)); let pass = 1; let q = s.q;
  if (!p.length) {
    const word = c.trim().split(' ').find((w) => w.length >= 4 && !GENERIC.has(w));
    if (word) {
      q = word; pass = 2;
      const r = await fec(`committees/?q=${encodeURIComponent(word)}&per_page=50&committee_type=Q&committee_type=N&cycle=2026`);
      p = (r.json?.results ?? []).map((x) => ({ id: x.committee_id, name: x.name, designation: x.designation, org: x.organization_type })).filter((x) => core(x.name).includes(` ${word} `));
    } else { pass = 'skipped: no distinctive word'; }
  }
  joins.push({ client: s.client, client_ids: s.client_ids, pass, query: q, plausible: p, status: p.length === 0 ? 'none found' : p.length === 1 ? 'single name match (unconfirmed)' : 'ambiguous' });
}
// Read by eye (judgment, recorded): single matches that name a different organization.
const WRONG = { 'TNC (US) HOLDINGS INC': 'Tennessee Chamber PAC, a different organization', 'BROADCAST MUSIC, INC.': 'Sinclair Broadcast Group PAC, a different organization' };
for (const j of joins) if (WRONG[j.client] && j.plausible.some((p) => /TENNESSEE|SINCLAIR/.test(p.name))) { j.status = 'single match, wrong organization (by eye)'; j.note = WRONG[j.client]; }
save('pub-b9-joins.json', joins);
const counts = joins.reduce((m, j) => ((m[j.status] = (m[j.status] ?? 0) + 1), m), {});
console.log('distinct client names', joins.length, counts);
for (const j of joins) console.log(`${j.status} | p${j.pass} | ${j.client} -> ${j.plausible.slice(0, 5).map((p) => `${p.id} ${p.name}`).join(' ; ')}${j.plausible.length > 5 ? ` (+${j.plausible.length - 5})` : ''}`);
const recipIds = [...new Set(members.flatMap((m) => m.committees.filter((c) => c.designation === 'P').map((c) => c.id)))];
const rq = recipIds.map((id) => `recipient_committee_id=${id}`).join('&');
const pacs = [...new Map(joins.filter((j) => j.status === 'single name match (unconfirmed)').map((j) => [j.plausible[0].id, { ...j.plausible[0], client: j.client }])).values()];
const disb = [];
for (const p of pacs) {
  const r = await fec(`schedules/schedule_b/?committee_id=${p.id}&${rq}&two_year_transaction_period=2026&per_page=100&sort=-disbursement_date`);
  const rows = r.json?.results ?? [];
  if ((r.json?.pagination?.count ?? 0) > 100) console.log('MORE THAN ONE PAGE', p.id);
  disb.push({ pac: p, status: r.status, count: r.json?.pagination?.count, rows: rows.map((d) => ({ sub_id: d.sub_id, date: d.disbursement_date, amount: d.disbursement_amount, recipient: d.recipient_name, recipient_committee_id: d.recipient_committee_id, memo: d.memo_code, desc: d.disbursement_description, image: d.pdf_url, filing: d.file_number, amendment: d.amendment_indicator })) });
}
// filter check: is recipient_committee_id honoured? Compare with the unfiltered count for one PAC.
for (const id of [pacs[0]?.id, 'C00502906']) { const u = await fec(`schedules/schedule_b/?committee_id=${id}&two_year_transaction_period=2026&per_page=1`); console.log('filter check', id, 'status', u.status, 'unfiltered count', u.json?.pagination?.count, 'filtered', disb.find((d) => d.pac.id === id)?.count); }
save('pub-b9-disbursements.json', disb);
const ranking = members.map((m) => {
  const ids = new Set(m.committees.filter((c) => c.designation === 'P').map((c) => c.id));
  const rows = disb.flatMap((d) => d.rows.filter((x) => ids.has(x.recipient_committee_id) && x.memo !== 'X').map((x) => ({ ...x, pac: d.pac.name, pac_id: d.pac.id, client: d.pac.client })));
  return { member: m.name, party: m.party, bioguide: m.bioguide, has_fec_id: m.fec_ids.length > 0, net: rows.reduce((a, x) => a + x.amount, 0), gross: rows.filter((x) => x.amount > 0).reduce((a, x) => a + x.amount, 0), voids_or_refunds: rows.filter((x) => x.amount < 0).length, n: rows.length, pacs: [...new Set(rows.map((x) => x.pac))], rows };
}).sort((a, b) => a.net - b.net || a.gross - b.gross);
save('pub-b9-ranking.json', ranking);
for (const t of ranking) console.log(`${t.member} (${t.party}) net $${t.net} gross $${t.gross} rows ${t.n} voids ${t.voids_or_refunds} PACs ${t.pacs.length}${t.has_fec_id ? '' : ' [NO FEC ID]'}`);
console.log(JSON.stringify(callSummary()));
console.log('slowest', [...calls].sort((a, b) => b.ms - a.ms).slice(0, 3).map((c) => `${c.status} ${c.ms}ms ${c.url.slice(0, 160)}`).join('\n'));
