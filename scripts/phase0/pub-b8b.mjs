// B8 step 2 (offline): per-client, per-quarter filing amounts for reports that name S. 1367. Grouped by client name,
// which merges client records across registrants on name alone; the count of such merges is reported.
import { readFileSync } from 'node:fs';
import { save, OUT } from './lib.mjs';
const t = JSON.parse(readFileSync(OUT + 'pub-b8-table.json', 'utf8')).filter((x) => x.bills_named.includes('s1367'));
const Q = { first_quarter: 'Q1', second_quarter: 'Q2', third_quarter: 'Q3', fourth_quarter: 'Q4' };
const by = {};
for (const x of t) {
  const e = (by[x.client] ??= { client: x.client, client_ids: new Set(), registrants: new Set(), quarters: {}, filings: 0, in_house: 0, outside: 0, no_amount: 0 });
  e.client_ids.add(x.client_id); e.registrants.add(x.registrant); e.filings++;
  const amt = x.income ?? x.expenses; if (amt == null) e.no_amount++; else if (x.expenses != null) e.in_house++; else e.outside++;
  const k = `${x.year} ${Q[x.period]}`; (e.quarters[k] ??= []).push({ amount: amt == null ? null : Number(amt), kind: x.expenses != null ? 'expenses (in-house)' : 'income (outside firm)', registrant: x.registrant, activities_on_filing: x.activities_on_filing, filing_uuid: x.filing_uuid });
}
const rows = Object.values(by).map((e) => ({ ...e, client_ids: [...e.client_ids], registrants: [...e.registrants], total_of_filing_amounts: Object.values(e.quarters).flat().reduce((a, q) => a + (q.amount ?? 0), 0) })).sort((a, b) => b.total_of_filing_amounts - a.total_of_filing_amounts);
save('pub-b8-by-client.json', { note: 'Amounts are whole-filing income or expenses, across every issue on the report, not spend on S. 1367.', reports: t.length, client_names: rows.length, client_ids: new Set(t.map((x) => x.client_id)).size, names_spanning_several_client_ids: rows.filter((r) => r.client_ids.length > 1).map((r) => ({ client: r.client, client_ids: r.client_ids, registrants: r.registrants })), single_activity_reports: t.filter((x) => x.activities_on_filing === 1).length, rows });
console.log(rows.length, 'names;', rows.filter((r) => r.client_ids.length > 1).map((r) => `${r.client} ${r.client_ids.join('/')}`).join(' | '));
console.log('single-activity reports', t.filter((x) => x.activities_on_filing === 1).length, 'of', t.length);
