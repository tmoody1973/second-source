// For each B9 client: lda.gov client records, in-house registrations, LD-203 `pacs`; then OpenFEC committee fields and Form 1.
// Run: node --env-file=.env.local scripts/phase0/pac/fetch.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { lda, fec, redact, callSummary, calls } from '../lib.mjs';

const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const save = (n, d) => writeFileSync(OUT + n, redact(JSON.stringify(d, null, 2)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ldaP = async (p) => { const r = await lda(p); await sleep(520); return r; }; // 120/min

const joins = JSON.parse(readFileSync(new URL('../out/pub-b9-joins.json', import.meta.url)));
const bulk = JSON.parse(readFileSync(OUT + 'bulk-match.json'));
const core = (n) => n.replace(/\([^)]*\)/g, ' ').replace(/\b(AND (VARIOUS|ITS) SUBSIDIARIES|INC|LLC|CORPORATION|CORP)\b\.?/gi, ' ')
  .replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim();

const errors = [];
async function ld203(registrantId) {
  const out = [];
  for (const year of [2025, 2026]) {
    const r = await ldaP(`contributions/?registrant_id=${registrantId}&filing_year=${year}&lobbyist_exclude=true&page_size=25`);
    if (!r.ok) { errors.push({ registrantId, year, status: r.status }); out.push({ year, failed: r.status }); continue; }
    for (const x of r.json.results) out.push({ year, filing_uuid: x.filing_uuid, filing_type: x.filing_type, dt_posted: x.dt_posted,
      registrant: x.registrant?.name, lobbyist: x.lobbyist ? `${x.lobbyist.first_name} ${x.lobbyist.last_name}` : null,
      no_contributions: x.no_contributions, pacs: x.pacs, items: (x.contribution_items || []).length });
    if (r.json.next) out.push({ year, truncated: true, count: r.json.count });
  }
  return out;
}

const names = joins.map((j) => ({ client: j.client, ids: j.client_ids }));
names.push({ client: 'ASCAP', ids: [] });
const lda203 = {};
const results = [];
for (const { client, ids } of names) {
  const own = [];
  for (const id of ids) {
    const r = await ldaP(`clients/${id}/`);
    if (!r.ok) { errors.push({ client, id, status: r.status }); own.push({ id, failed: r.status }); continue; }
    own.push({ id, name: r.json.name, self_select: r.json.client_self_select, registrant_id: r.json.registrant?.id, registrant: r.json.registrant?.name });
  }
  const q = core(client);
  const s = await ldaP(`clients/?client_name=${encodeURIComponent(q)}&page_size=25`);
  let byName = [];
  if (!s.ok) errors.push({ client, q, status: s.status });
  else byName = s.json.results.map((c) => ({ id: c.id, name: c.name, self_select: c.client_self_select, registrant_id: c.registrant?.id, registrant: c.registrant?.name }));
  const inHouse = [...own, ...byName].filter((c) => c.self_select === true);
  for (const c of inHouse) if (!(c.registrant_id in lda203)) lda203[c.registrant_id] = await ld203(c.registrant_id);
  results.push({ client, q, own, byName_count: s.json?.count ?? null, byName_truncated: Boolean(s.json?.next), byName_inhouse: byName.filter((c) => c.self_select === true), own_inhouse: own.filter((c) => c.self_select === true) });
}
save('lda.json', { results, lda203, errors });

// OpenFEC: API view of the committees in play (B9 picks, bulk exact/near), max 10 IDs per call.
const ids = new Set();
for (const j of joins) for (const p of j.plausible) ids.add(p.id);
for (const r of bulk.results) for (const x of [...r.exact, ...r.near]) ids.add(x.CMTE_ID);
for (const x of ['C00228296', 'C00424788', 'C00186288', 'C00360354', 'C00094185']) ids.add(x);
const list = [...ids];
const api = {};
const fecErr = [];
for (let i = 0; i < list.length; i += 10) {
  const qs = list.slice(i, i + 10).map((x) => `committee_id=${x}`).join('&');
  const r = await fec(`committees/?${qs}&per_page=20`);
  if (!r.ok) { fecErr.push({ group: i / 10, status: r.status }); continue; }
  for (const c of r.json.results) api[c.committee_id] = { name: c.name, affiliated_committee_name: c.affiliated_committee_name,
    designation: c.designation, organization_type: c.organization_type, committee_type: c.committee_type, sponsor_candidate_ids: c.sponsor_candidate_ids };
}
// Form 1 for a handful: e-filed Form 1 fields, and the filings list (paper and electronic) with PDF links.
const form1 = {};
for (const id of ['C00227546', 'C00502906', 'C00186288', 'C00360354', 'C00094185', 'C00228296', 'C00424788']) {
  const e = await fec(`efile/form1/?committee_id=${id}&per_page=5&sort=-load_timestamp`);
  const f = await fec(`filings/?committee_id=${id}&form_type=F1&per_page=5&sort=-receipt_date`);
  const d = await fec(`committee/${id}/`);
  form1[id] = {
    efile: e.ok ? e.json.results.map((x) => ({ file_number: x.file_number, load_timestamp: x.load_timestamp, affiliated_committee_name: x.affiliated_committee_name, affiliated_committee_id: x.affiliated_committee_id, affiliated_relationship_code: x.affiliated_relationship_code, organization_type: x.organization_type, committee_name: x.committee_name })) : { failed: e.status },
    efile_count: e.json?.pagination?.count ?? null,
    filings: f.ok ? f.json.results.map((x) => ({ receipt_date: x.receipt_date, form_type: x.form_type, pdf_url: x.pdf_url, amendment_indicator: x.amendment_indicator, file_number: x.file_number })) : { failed: f.status },
    filings_count: f.json?.pagination?.count ?? null,
    detail: d.ok ? (({ affiliated_committee_name, lobbyist_registrant_pac, designation, organization_type, name }) => ({ name, affiliated_committee_name, lobbyist_registrant_pac, designation, organization_type }))(d.json.results[0] || {}) : { failed: d.status },
  };
}
save('fec.json', { api, form1, fecErr, asked: list.length });
save('calls.json', calls);
console.log(JSON.stringify({ summary: callSummary(), ldaErrors: errors.length, fecErr, apiCommittees: Object.keys(api).length, asked: list.length }));
