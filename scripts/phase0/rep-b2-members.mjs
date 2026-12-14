// B2 step 1: Senate Judiciary (SSJU) members -> bioguide -> FEC candidate IDs -> principal/authorized committees (2026 cycle).
import { getJson, fec, save, callSummary, calls } from './lib.mjs';
const cm = await getJson('https://unitedstates.github.io/congress-legislators/committee-membership-current.json', { label: 'legislators' });
const leg = await getJson('https://unitedstates.github.io/congress-legislators/legislators-current.json', { label: 'legislators' });
const ssju = cm.json.SSJU;
const byBio = new Map(leg.json.map((l) => [l.id.bioguide, l]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const members = [];
for (const m of ssju) {
  const l = byBio.get(m.bioguide);
  const fecIds = l?.id?.fec || [];
  const committees = [];
  for (const cid of fecIds.filter((x) => x.startsWith('S'))) {
    const r = await fec(`candidate/${cid}/committees/?cycle=2026&per_page=50`);
    for (const c of r.json?.results || []) committees.push({ candidate_id: cid, committee_id: c.committee_id, name: c.name, designation: c.designation, type: c.committee_type });
    await sleep(150);
  }
  members.push({ name: m.name, party: m.party, rank: m.rank, title: m.title, bioguide: m.bioguide, fecCandidateIds: fecIds, committees });
}
// Graham-style gap: no FEC ID in legislators-current. Try OpenFEC candidate search by name+state, record as a name join.
for (const m of members.filter((x) => !x.fecCandidateIds.some((i) => i.startsWith('S')))) {
  const l = byBio.get(m.bioguide);
  const r = await fec(`candidates/?name=${encodeURIComponent(l.name.last)}&state=${l.terms.at(-1).state}&office=S&per_page=20`);
  m.nameSearch = (r.json?.results || []).map((c) => ({ candidate_id: c.candidate_id, name: c.name, cycles: c.cycles?.slice(-3) }));
}
save('rep-b2-ssju-members.json', { committeeSize: ssju.length, members, calls: callSummary(), slowest: calls.reduce((a, c) => (c.ms > a.ms ? c : a), { ms: 0 }) });
for (const m of members) console.log(m.rank, m.name, m.party, m.fecCandidateIds.join('|'), m.committees.map((c) => `${c.committee_id}:${c.designation}`).join(' '), m.nameSearch ? JSON.stringify(m.nameSearch) : '');
console.log(JSON.stringify(callSummary()));
