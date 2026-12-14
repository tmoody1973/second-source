// B12 step 1: LD-203 reports for ASCAP's registrants, 2026 mid-year.
import { ldaAll, save, callSummary, calls } from './lib.mjs';
const out = {};
for (const [name, id] of [['RADIUS ADVOCACY, LLC', 400599826], ['THORN RUN PARTNERS', 400534596], ['CAPITOL DOME ADVOCACY', 401110173]]) {
  const { rows, pages } = await ldaAll(`contributions/?registrant_id=${id}&filing_year=2026&page_size=25`);
  out[name] = rows;
  const items = rows.flatMap((r) => r.contribution_items ?? []);
  console.log(name, 'reports', rows.length, 'pages', pages, 'items', items.length, 'types', JSON.stringify(items.reduce((m, i) => ((m[i.contribution_type] = (m[i.contribution_type] ?? 0) + 1), m), {})), 'no-contrib reports', rows.filter((r) => r.no_contributions).length);
}
save('pub-b12-ld203.json', out);
const r0 = Object.values(out).flat().find((r) => r.contribution_items?.length);
console.log(JSON.stringify({ ...r0, contribution_items: r0?.contribution_items.slice(0, 2) }, null, 1).slice(0, 2500));
console.log(JSON.stringify(callSummary()));
console.log('slowest', [...calls].sort((a, b) => b.ms - a.ms).slice(0, 2).map((c) => `${c.ms}ms ${c.url}`).join('\n'));
