// SJ: every senator in the most recent 2026 roll-call vote resolves to exactly one bioguide ID via congress-legislators.
import { getJson, save, callSummary, calls } from './lib.mjs';
const UA = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36' };
const menu = await getJson('https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_119_2.xml', { headers: UA, label: 'senate-menu' });
const menuXml = (await (await fetch('https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_119_2.xml', { headers: UA })).text());
save('rep-sj-vote-menu.xml', menuXml);
const nums = [...menuXml.matchAll(/<vote_number>(\d+)<\/vote_number>/g)].map((m) => Number(m[1]));
const latest = Math.max(...nums);
const nnnnn = String(latest).padStart(5, '0');
const url = `https://www.senate.gov/legislative/LIS/roll_call_votes/vote1192/vote_119_2_${nnnnn}.xml`;
const vote = await getJson(url, { headers: UA, label: 'senate-vote' });
const voteXml = await (await fetch(url, { headers: UA })).text();
save(`rep-sj-vote_119_2_${nnnnn}.xml`, voteXml);
const members = [...voteXml.matchAll(/<member>([\s\S]*?)<\/member>/g)].map((m) => {
  const g = (t) => (m[1].match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) || [])[1]?.trim();
  return { name: g('member_full'), last: g('last_name'), state: g('state'), party: g('party'), lis: g('lis_member_id'), vote: g('vote_cast') };
});
const leg = await getJson('https://unitedstates.github.io/congress-legislators/legislators-current.json', { label: 'legislators' });
const byLis = new Map();
for (const l of leg.json) if (l.id.lis) byLis.set(l.id.lis, [...(byLis.get(l.id.lis) || []), l]);
const rows = members.map((m) => { const hits = byLis.get(m.lis) || []; return { ...m, matches: hits.length, bioguide: hits.map((h) => h.id.bioguide), fec: hits.flatMap((h) => h.id.fec || []) }; });
const title = (voteXml.match(/<vote_title>([\s\S]*?)<\/vote_title>/) || [])[1];
const date = (voteXml.match(/<vote_date>([\s\S]*?)<\/vote_date>/) || [])[1];
const summary = { voteNumber: latest, voteDate: date, voteTitle: title, senators: rows.length,
  resolvedExactlyOne: rows.filter((r) => r.matches === 1).length, unresolved: rows.filter((r) => r.matches === 0).map((r) => r),
  multiple: rows.filter((r) => r.matches > 1), distinctBioguide: new Set(rows.flatMap((r) => r.bioguide)).size,
  senatorsWithNoFecId: rows.filter((r) => r.matches === 1 && r.fec.length === 0).map((r) => r.name),
  menuStatus: menu.status, voteStatus: vote.status, calls: callSummary(), slowest: calls.reduce((a, c) => (c.ms > a.ms ? c : a), { ms: 0 }) };
save('rep-sj-join.json', { summary, rows });
console.log(JSON.stringify(summary, null, 1)); console.log(rows.slice(0, 2));
