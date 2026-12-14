// B9 step 1: Judiciary members, their FEC committees, and FEC PAC name search for each B8 client.
import { readFileSync } from 'node:fs';
import { getJson, fec, save, callSummary, OUT } from './lib.mjs';
const gh = 'https://unitedstates.github.io/congress-legislators/';
const mem = (await getJson(gh + 'committee-membership-current.json', { label: 'github' })).json;
const leg = (await getJson(gh + 'legislators-current.json', { label: 'github' })).json;
const ssju = mem.SSJU;
const members = ssju.map((m) => {
  const l = leg.find((x) => x.id.bioguide === m.bioguide);
  return { name: m.name, party: m.party, rank: m.rank, title: m.title, bioguide: m.bioguide, fec_ids: l?.id.fec ?? [], lis: l?.id.lis };
});
// principal campaign committees for every FEC candidate ID
for (const m of members) {
  m.committees = [];
  for (const id of m.fec_ids) {
    const r = await fec(`candidate/${id}/committees/?per_page=50`);
    for (const c of r.json?.results ?? []) m.committees.push({ id: c.committee_id, name: c.name, designation: c.designation, type: c.committee_type, cycles: c.cycles?.slice(-4), via: id });
  }
}
save('pub-b9-ssju-members.json', members);
// B8 clients that named S. 1367
const table = JSON.parse(readFileSync(OUT + 'pub-b8-table.json', 'utf8')).filter((t) => t.bills_named.includes('s1367'));
const clients = [...new Map(table.map((t) => [t.client_id, t.client])).entries()];
const STOP = /\b(INC|INCORPORATED|LLC|L\.L\.C|LP|LLP|CORP|CORPORATION|CO|COMPANY|THE|AND VARIOUS SUBSIDIARIES|AND ITS SUBSIDIARIES|HOLDINGS|USA|U\.S\.A|OF THE U\.S\.A|ASSN|ASSOCIATION)\b\.?/g;
const core = (s) => s.toUpperCase().replace(/\(.*?\)/g, ' ').replace(/[.,&]/g, ' ').replace(STOP, ' ').replace(/\s+/g, ' ').trim();
const search = [];
for (const [cid, name] of clients) {
  const q = core(name);
  const r = await fec(`committees/?q=${encodeURIComponent(q)}&per_page=50&committee_type=Q&committee_type=N&cycle=2026`);
  search.push({ client_id: cid, client: name, q, status: r.status, ms: r.ms, results: (r.json?.results ?? []).map((c) => ({ id: c.committee_id, name: c.name, type: c.committee_type, designation: c.designation, org: c.organization_type, filing_frequency: c.filing_frequency, cycles: c.cycles?.slice(-3) })) });
}
save('pub-b9-pac-search.json', search);
for (const s of search) console.log(`${s.client} [q=${s.q}] -> ${s.results.length}: ${s.results.slice(0, 6).map((r) => `${r.id} ${r.name} (${r.designation}/${r.org})`).join(' | ')}`);
console.log(members.map((m) => `${m.name} ${m.party} fec=${m.fec_ids.join(',')} comms=${m.committees.filter((c) => c.designation === 'P').map((c) => c.id).join(',')}`).join('\n'));
console.log(JSON.stringify(callSummary()));
