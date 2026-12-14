// B8: who lobbied on S. 1367 (NO FAKES)? Union of phrase searches, de-duplicated, confirmed locally by regex.
import { ldaAll, save, callSummary, calls } from './lib.mjs';
const phrases = ['%22NO+FAKES%22', '%22S.+1367%22', '%22S.1367%22', 'NOFAKES', '%22S.+4591%22', '%22H.R.+2794%22', '%22H.R.+8915%22', '1367'];
const all = new Map(); const perQuery = {};
for (const y of [2025, 2026]) for (const q of phrases) {
  const { rows, pages, truncated } = await ldaAll(`filings/?filing_year=${y}&filing_specific_lobbying_issues=${q}&page_size=25&ordering=dt_posted`);
  perQuery[`${y} ${q}`] = { unique: rows.length, pages, truncated };
  for (const r of rows) all.set(r.filing_uuid, r);
}
const RX = {
  s1367: /(?<![A-Z.])S\.?\s?1367\b/i,
  nofakes: /NO\s?FAKES/i,
  s4591: /(?<![A-Z.])S\.?\s?4591\b/i,
  hr2794: /H\.?\s?R\.?\s?2794\b/i,
  hr8915: /H\.?\s?R\.?\s?8915\b/i,
};
const rows = [...all.values()].map((f) => {
  const tags = {}; const acts = [];
  for (const a of f.lobbying_activities ?? []) {
    const d = a.description ?? ''; const hit = Object.keys(RX).filter((k) => RX[k].test(d));
    for (const k of hit) tags[k] = true;
    if (hit.length) acts.push({ code: a.general_issue_code, hit });
  }
  return { f, tags, acts };
}).filter((x) => Object.keys(x.tags).length);
save('pub-b8-filings.json', rows.map((x) => x.f));
// Amendments replace originals: keep the latest-posted report per registrant, client, year and period.
const reports = rows.filter((x) => !['RR', 'RA'].includes(x.f.filing_type));
const latest = new Map();
for (const x of reports) {
  const k = `${x.f.registrant.id}|${x.f.client.id}|${x.f.filing_year}|${x.f.filing_period}`;
  const prev = latest.get(k);
  if (!prev || x.f.dt_posted > prev.f.dt_posted) latest.set(k, { ...x, superseded: prev ? [...(prev.superseded ?? []), prev.f.filing_uuid] : [] });
  else prev.superseded = [...(prev.superseded ?? []), x.f.filing_uuid];
}
const table = [...latest.values()].map((x) => ({
  client: x.f.client.name, client_id: x.f.client.id, registrant: x.f.registrant.name, registrant_id: x.f.registrant.id,
  year: x.f.filing_year, period: x.f.filing_period, filing_type: x.f.filing_type, dt_posted: x.f.dt_posted,
  income: x.f.income, expenses: x.f.expenses, activities_on_filing: x.f.lobbying_activities.length,
  activities_naming_bill: x.acts.length, bills_named: Object.keys(x.tags), filing_uuid: x.f.filing_uuid,
  superseded: x.superseded, print_url: `https://lda.gov/filings/public/filing/${x.f.filing_uuid}/print/`,
}));
save('pub-b8-table.json', table);
const regs = rows.filter((x) => ['RR', 'RA'].includes(x.f.filing_type));
console.log({ perQuery, unionFilings: all.size, confirmedByRegex: rows.length, registrations: regs.length, reportsAfterAmendments: table.length });
const by = (k) => table.filter((t) => t.bills_named.includes(k));
console.log('naming S.1367:', by('s1367').length, 'clients', new Set(by('s1367').map((t) => t.client_id)).size);
console.log('naming any NO FAKES version:', table.length, 'clients', new Set(table.map((t) => t.client_id)).size);
console.log(JSON.stringify(callSummary()));
