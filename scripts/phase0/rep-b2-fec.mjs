// B2 step 2: do new AI clients (B1) or their PACs appear as donors to Senate Judiciary members' campaign committees (2025-2026)?
import { readFileSync } from 'node:fs';
import { fec, save, callSummary, calls, OUT } from './lib.mjs';
import { clean, containsPhrase } from './rep-names.mjs';
const list = JSON.parse(readFileSync(OUT + 'rep-b1-list.json'));
const { members } = JSON.parse(readFileSync(OUT + 'rep-b2-ssju-members.json'));
const memberCmtes = members.flatMap((m) => m.committees.filter((c) => ['P', 'A'].includes(c.designation)).map((c) => ({ ...c, member: m.name })));
// OpenFEC allows at most 10 committee_id values per call (422 otherwise): chunk, and fail loudly on any non-200.
const chunks = []; for (let i = 0; i < memberCmtes.length; i += 10) chunks.push(memberCmtes.slice(i, i + 10).map((c) => `committee_id=${c.committee_id}`).join('&'));
const errors = [];
async function schedA(filter) {
  const out = []; let count = 0;
  for (const ch of chunks) { const r = await fec(`schedules/schedule_a/?${ch}&${filter}&two_year_transaction_period=2026&per_page=100`); await sleep(200);
    if (r.status !== 200) { errors.push({ filter, status: r.status, text: r.text }); continue; }
    count += r.json.pagination.count; out.push(...r.json.results); }
  return { count, results: out };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const byCmte = new Map(memberCmtes.map((c) => [c.committee_id, c.member]));
const names = [...new Set(list.map((x) => clean(x.client)))];
const joins = [];
for (const name of names) {
  const q = encodeURIComponent(name);
  // (a) client name -> FEC committee (its PAC?)
  const c = await fec(`committees/?q=${q}&per_page=20`); await sleep(250);
  const cands = (c.json?.results || []).map((r) => ({ committee_id: r.committee_id, name: r.name, type: r.committee_type, org: r.organization_type, cycles: (r.cycles || []).slice(-2) }));
  const plausible = cands.filter((r) => containsPhrase(r.name, name) && !['H', 'S', 'P'].includes(r.type));
  // (b) client name as contributor on Judiciary members' committees
  const a = await schedA(`contributor_name=${q}`);
  const receipts = a.results.map((r) => ({ recipient: byCmte.get(r.committee_id), committee_id: r.committee_id, contributor_name: r.contributor_name, contributor_id: r.contributor_id, entity_type: r.entity_type, amount: r.contribution_receipt_amount, date: r.contribution_receipt_date, employer: r.contributor_employer, sub_id: r.sub_id, pdf_url: r.pdf_url }));
  // (c) ID hop: for each plausible PAC, receipts on member committees by contributor_id (an FEC identifier)
  const pacReceipts = [];
  for (const p of plausible) {
    const b = await schedA(`contributor_id=${p.committee_id}`);
    for (const r of b.results) pacReceipts.push({ pac: p.committee_id, pac_name: p.name, recipient: byCmte.get(r.committee_id), committee_id: r.committee_id, amount: r.contribution_receipt_amount, date: r.contribution_receipt_date, sub_id: r.sub_id, pdf_url: r.pdf_url });
  }
  const nonIndividual = receipts.filter((r) => r.entity_type !== 'IND');
  joins.push({ client: name, fecCommitteeSearchHits: cands.length, plausiblePacs: plausible, committeeJoin: plausible.length === 0 ? 'none' : plausible.length === 1 ? 'one plausible (unconfirmed)' : 'ambiguous',
    scheduleACount: a.count, receiptsIndividual: receipts.length - nonIndividual.length, receiptsNonIndividual: nonIndividual, pacReceipts,
    otherSearchHits: cands.filter((r) => !plausible.includes(r)).slice(0, 4).map((r) => r.name) });
}
const s = {
  memberCommittees: memberCmtes.length, membersWithNoCommittee: members.filter((m) => !m.committees.length).map((m) => m.name),
  distinctClientNames: names.length,
  committeeJoin: { none: joins.filter((j) => j.committeeJoin === 'none').length, onePlausibleUnconfirmed: joins.filter((j) => j.committeeJoin.startsWith('one')).length, ambiguous: joins.filter((j) => j.committeeJoin === 'ambiguous').length },
  clientsWithNonIndividualNameReceipts: joins.filter((j) => j.receiptsNonIndividual.length).length,
  clientsWithIndividualNameHits: joins.filter((j) => j.receiptsIndividual).length,
  clientsWithPacReceipts: joins.filter((j) => j.pacReceipts.length).length,
  totalPacReceipts: joins.reduce((n, j) => n + j.pacReceipts.length, 0),
  errors: errors.length, errorSample: errors.slice(0, 3),
  calls: callSummary(), slowest: calls.reduce((x, y) => (y.ms > x.ms ? y : x), { ms: 0 }),
};
save('rep-b2-fec-joins.json', { summary: s, joins });
console.log(JSON.stringify(s, null, 1));
for (const j of joins.filter((j) => j.plausiblePacs.length || j.receiptsNonIndividual.length || j.pacReceipts.length)) console.log(JSON.stringify({ client: j.client, join: j.committeeJoin, pacs: j.plausiblePacs.map((p) => `${p.committee_id} ${p.name}`), nonInd: j.receiptsNonIndividual.map((r) => `${r.contributor_name}->${r.recipient} ${r.amount} ${r.date}`), pac: j.pacReceipts.map((r) => `${r.pac_name}->${r.recipient} ${r.amount} ${r.date}`) }));
