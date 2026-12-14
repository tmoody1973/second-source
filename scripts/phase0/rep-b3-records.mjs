// B3: starting only from the B1 row "US AI | STINSON LLP", walk the records for the same client name across all years.
// The press item is NOT used as input; we only compare at the end.
import { ldaAll, save, callSummary, calls } from './lib.mjs';
import { norm } from './rep-names.mjs';
const { rows, pages, truncated } = await ldaAll('filings/?client_name=US+AI&page_size=25&ordering=dt_posted', 60);
const exact = rows.filter((f) => norm(f.client?.name) === 'US AI');
const others = [...new Set(rows.filter((f) => norm(f.client?.name) !== 'US AI').map((f) => f.client?.name))];
const timeline = exact.map((f) => ({ filing_uuid: f.filing_uuid, filing_type: f.filing_type, year: f.filing_year, period: f.filing_period_display, dt_posted: f.dt_posted,
  registrant: f.registrant?.name, client_id: f.client?.id, income: f.income, expenses: f.expenses, effective_date: f.client?.effective_date,
  issues: f.lobbying_activities?.map((a) => a.general_issue_code).join(','), descriptions: f.lobbying_activities?.map((a) => a.description?.slice(0, 120)),
  lobbyists: [...new Set(f.lobbying_activities?.flatMap((a) => a.lobbyists.map((l) => `${l.lobbyist.first_name} ${l.lobbyist.last_name}${l.covered_position ? ' [covered: ' + l.covered_position.slice(0, 80) + ']' : ''}`)))] }));
save('rep-b3-usai-filings.json', rows);
const s = { apiRows: rows.length, pages, truncated, exactNameFilings: exact.length, otherClientNamesMatched: others.length, otherNamesSample: others.slice(0, 12),
  registrantsExact: [...new Set(exact.map((f) => f.registrant?.name))], calls: callSummary(), slowest: calls.reduce((x, y) => (y.ms > x.ms ? y : x), { ms: 0 }) };
save('rep-b3-usai-timeline.json', { summary: s, timeline });
console.log(JSON.stringify(s, null, 1));
for (const t of timeline) console.log(t.dt_posted?.slice(0, 10), t.filing_type, t.year, t.registrant, 'inc', t.income, 'exp', t.expenses, t.issues, '|', t.filing_uuid, '|', JSON.stringify(t.descriptions).slice(0, 160), '|', t.lobbyists.join('; ').slice(0, 200));
