// C1/C2: build the producer's path by hand from saved records only: S. 1367 -> largest Q3 2026 clients -> former staffers on that activity.
import { readFileSync } from 'node:fs';
import { save, OUT } from './lib.mjs';
const all = JSON.parse(readFileSync(OUT + 'ai-filings-2026-ordered.json'));
const bill = JSON.parse(readFileSync(OUT + 'rep-c-bill-s1367.json')).bill.bill;
const RE = /\bS\.?\s?1367\b/i; // the number itself: "NO FAKES" also names H.R. 2794, S. 4591 and H.R. 8915
const hits = all.filter((f) => f.lobbying_activities.some((a) => RE.test(a.description || '')));
// keep the latest version of each client+period (amendments supersede originals)
const latest = new Map();
for (const f of hits) { const k = `${f.client.id}|${f.filing_period}`; if (!latest.has(k) || latest.get(k).dt_posted < f.dt_posted) latest.set(k, f); }
const q3 = [...latest.values()].filter((f) => f.filing_period === 'third_quarter');
const amt = (f) => Number(f.expenses ?? f.income ?? 0);
q3.sort((a, b) => amt(b) - amt(a));
const staffers = (f) => f.lobbying_activities.filter((a) => RE.test(a.description || '')).flatMap((a) => a.lobbyists
  .filter((l) => l.covered_position && !/^\s*(n\/?a|none)\s*$/i.test(l.covered_position))
  .map((l) => ({ id: l.lobbyist.id, name: `${l.lobbyist.first_name} ${l.lobbyist.last_name}`, covered_position: l.covered_position, activity_issue: a.general_issue_code, activity_excerpt: (a.description.match(new RegExp(`.{0,80}(${RE.source}).{0,80}`, 'i')) || [a.description.slice(0, 160)])[0] })));
const ranking = q3.slice(0, 10).map((f, i) => ({ rank: i + 1, client: f.client.name, filing_uuid: f.filing_uuid, filing_type: f.filing_type, amount: amt(f), amount_field: f.expenses != null ? 'expenses' : 'income', staffers: staffers(f).length }));
const chosen = q3.filter((f) => staffers(f).length).slice(0, 2);
const nodes = [{ id: 'bill:s1367-119', kind: 'bill', label: `S. 1367 (119th): ${bill.title}`, record: { source: 'congress.gov', url: `https://www.congress.gov/bill/119th-congress/senate-bill/1367`, introduced: bill.introducedDate, sponsor: bill.sponsors?.[0]?.fullName, latest_action: bill.latestAction } }];
const links = [];
for (const f of chosen) {
  const s = staffers(f)[0];
  nodes.push({ id: `client:${f.client.id}`, kind: 'client', label: f.client.name });
  nodes.push({ id: `lobbyist:${s.id}`, kind: 'lobbyist', label: s.name });
  const rec = { source: 'lda.gov', filing_uuid: f.filing_uuid, filing_type: f.filing_type, filing_period: f.filing_period_display, dt_posted: f.dt_posted, registrant: f.registrant.name, filing_document_url: f.filing_document_url, amount: amt(f), amount_field: f.expenses != null ? 'expenses' : 'income' };
  links.push({ from: 'bill:s1367-119', to: `client:${f.client.id}`, style: 'solid', label: `LD-2 ${f.filing_type} · lobbied on S. 1367 · ${f.filing_period_display.split(' (')[0]} 2026 · ${rec.amount_field} $${rec.amount.toLocaleString('en-US')} (whole filing, all issues)`, record: { ...rec, activity_excerpt: s.activity_excerpt } });
  links.push({ from: `client:${f.client.id}`, to: `lobbyist:${s.id}`, style: 'solid', label: `LD-2 ${f.filing_type} · listed lobbyist on S. 1367 activity · ${f.dt_posted.slice(0, 10)} · covered position disclosed`, record: { ...rec, lobbyist: s.name, covered_position: s.covered_position, activity_excerpt: s.activity_excerpt } });
}
const path = { built: '2026-12-14', question: 'S. 1367 -> largest Q3 2026 lobbying clients naming it -> former government staff listed on that activity', nodes, links,
  excluded: { inferred_links: [], note: 'No inferred link used. Every link cites one filing_uuid saved in ai-filings-2026-ordered.json.' }, ranking };
save('rep-c-path.json', path);
console.log(JSON.stringify({ s1367Filings: hits.length, latestVersions: latest.size, q3: q3.length, ranking, nodes: nodes.map((n) => n.label), links: links.map((l) => [l.label, l.record.filing_uuid]) }, null, 1));
