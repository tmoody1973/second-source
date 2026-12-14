// B3: who lobbied for "Anthropic" in 2025-2026, from records alone (no AI phrase, no firm name given). Compare with press afterwards.
import { ldaAll, save, callSummary, calls } from './lib.mjs';
import { norm } from './rep-names.mjs';
const all = [];
for (const yr of [2025, 2026]) { const { rows } = await ldaAll(`filings/?filing_year=${yr}&client_name=ANTHROPIC&page_size=25&ordering=dt_posted`, 40); all.push(...rows); }
const clientNames = [...new Set(all.map((f) => f.client?.name))];
const mine = all.filter((f) => /^ANTHROPIC( PBC)?$/.test(norm(f.client?.name)));
// latest version per registrant+year+period (amendments supersede)
const latest = new Map();
for (const f of mine.filter((f) => !['RR', 'RA'].includes(f.filing_type))) { const k = `${f.registrant.id}|${f.filing_year}|${f.filing_period}`; if (!latest.has(k) || latest.get(k).dt_posted < f.dt_posted) latest.set(k, f); }
const byReg = {};
for (const f of latest.values()) {
  const r = (byReg[f.registrant.name] ??= { registrant: f.registrant.name, reports: 0, income: 0, expenses: 0, periods: [], entities: {}, lobbyists: {} });
  r.reports++; r.income += Number(f.income || 0); r.expenses += Number(f.expenses || 0);
  r.periods.push({ y: f.filing_year, p: f.filing_period, type: f.filing_type, income: f.income, expenses: f.expenses, filing_uuid: f.filing_uuid, dt_posted: f.dt_posted });
  const key = `${f.filing_year} ${f.filing_period}`;
  r.entities[key] = [...new Set(f.lobbying_activities.flatMap((a) => a.government_entities.map((g) => g.name)))];
  for (const a of f.lobbying_activities) for (const l of a.lobbyists) { const n = `${l.lobbyist.first_name} ${l.lobbyist.last_name}`; (r.lobbyists[n] ??= { reports: new Set(), covered: l.covered_position || null }).reports.add(f.filing_uuid); if (l.covered_position) r.lobbyists[n].covered = l.covered_position; }
}
for (const r of Object.values(byReg)) for (const l of Object.values(r.lobbyists)) l.reports = l.reports.size;
save('rep-b3-anthropic-filings.json', all);
const s = { apiRows: all.length, clientNamesMatched: clientNames, exactAnthropicFilings: mine.length, quarterlyReportsLatestVersion: latest.size,
  registrants: Object.values(byReg).map((r) => ({ registrant: r.registrant, reports: r.reports, income: r.income, expenses: r.expenses })).sort((a, b) => (b.income + b.expenses) - (a.income + a.expenses)),
  calls: callSummary(), slowest: calls.reduce((x, y) => (y.ms > x.ms ? y : x), { ms: 0 }) };
save('rep-b3-anthropic-byregistrant.json', { summary: s, byRegistrant: byReg });
console.log(JSON.stringify(s, null, 1));
