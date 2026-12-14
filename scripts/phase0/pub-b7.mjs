// B7: break one real 2026 LD-2 filing into readable parts; confirm its print page returns 200.
import { readFileSync } from 'node:fs';
import { getJson, lda, save, callSummary, calls, OUT } from './lib.mjs';
const UUID = process.argv[2] ?? '9c77e617-034a-4699-9be7-ad87582b6061';
const saved = JSON.parse(readFileSync(OUT + 'ai-filings-2026-ordered.json', 'utf8')).find((f) => f.filing_uuid === UUID);
const live = await lda(`filings/${UUID}/`);
const printUrl = `https://lda.gov/filings/public/filing/${UUID}/print/`;
const p = await getJson(printUrl, { headers: { 'User-Agent': 'Mozilla/5.0' }, label: 'lda-print' });
const f = live.json ?? saved;
const name = (l) => [l.first_name, l.middle_name, l.last_name, l.suffix_display].filter(Boolean).join(' ');
const parts = {
  filing: { uuid: f.filing_uuid, type: f.filing_type_display, year: f.filing_year, period: f.filing_period_display, posted: f.dt_posted, posted_by: f.posted_by_name, document_url: f.filing_document_url, print_url: printUrl, print_status: p.status, print_ms: p.ms, print_bytes_sample: p.text.slice(0, 120) },
  registrant: { id: f.registrant.id, name: f.registrant.name, city: f.registrant.city, state: f.registrant.state, contact: f.registrant.contact_name },
  client: { id: f.client.id, name: f.client.name, description: f.client.general_description, state: f.client.state, country: f.client.country_display },
  money: { income: f.income, expenses: f.expenses, expenses_method: f.expenses_method_display, note: 'One amount for the whole report, across every issue below.' },
  activities: f.lobbying_activities.map((a) => ({ issue_code: a.general_issue_code, issue: a.general_issue_code_display, description: a.description, government_entities: a.government_entities.map((g) => g.name), lobbyists: a.lobbyists.map((l) => ({ name: name(l.lobbyist), id: l.lobbyist.id, covered_position: l.covered_position || null, new: l.new })) })),
  foreign_entities: f.foreign_entities, affiliated_organizations: f.affiliated_organizations, conviction_disclosures: f.conviction_disclosures,
  live_matches_saved: JSON.stringify(live.json?.lobbying_activities) === JSON.stringify(saved?.lobbying_activities),
};
save('pub-b7-filing.json', { raw: f, parts });
console.log(JSON.stringify(parts, null, 1));
console.log(calls.map((c) => `${c.status} ${c.ms}ms ${c.url}`).join('\n'));
