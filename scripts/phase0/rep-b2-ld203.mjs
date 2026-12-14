// B2 step 3: LD-203 contribution reports (2025, 2026) filed under the B1 registrants: any payee/honoree naming a Judiciary member?
import { readFileSync } from 'node:fs';
import { ldaAll, save, callSummary, calls, OUT } from './lib.mjs';
import { norm } from './rep-names.mjs';
const list = JSON.parse(readFileSync(OUT + 'rep-b1-list.json'));
const { members } = JSON.parse(readFileSync(OUT + 'rep-b2-ssju-members.json'));
const leg = JSON.parse(readFileSync(OUT + 'rep-legislators-current.json'));
const byBio = new Map(leg.map((l) => [l.id.bioguide, l]));
const mem = members.map((m) => { const l = byBio.get(m.bioguide); return { name: m.name, last: norm(l.name.last.split(' ')[0]), first: norm(l.name.first), nick: l.name.nickname ? norm(l.name.nickname) : null,
  committees: m.committees.map((c) => norm(c.name)) }; });
const regs = [...new Map(list.map((x) => [x.registrant_id, x.registrant])).entries()];
const items = []; const perReg = [];
for (const [rid, rname] of regs) {
  for (const yr of [2025, 2026]) {
    const { rows, pages, truncated } = await ldaAll(`contributions/?filing_year=${yr}&registrant_id=${rid}&page_size=25`, 40);
    perReg.push({ registrant_id: rid, registrant: rname, year: yr, reports: rows.length, pages, truncated });
    for (const f of rows) for (const it of f.contribution_items || []) items.push({ registrant: rname, registrant_id: rid, filing_uuid: f.filing_uuid, filing_type: f.filing_type, filing_year: f.filing_year, lobbyist: f.lobbyist ? `${f.lobbyist.first_name} ${f.lobbyist.last_name}` : null, ...it });
  }
}
const hits = [];
for (const it of items) {
  const text = ` ${norm(it.payee_name)} | ${norm(it.honoree_name)} `;
  for (const m of mem) {
    if (!new RegExp(`\\b${m.last}\\b`).test(text)) continue;
    const firstToo = [m.first, m.nick].filter(Boolean).some((f) => new RegExp(`\\b${f}\\b`).test(text));
    const cmteName = m.committees.some((c) => c && text.includes(c));
    hits.push({ member: m.name, strength: cmteName ? 'payee = member FEC committee name' : firstToo ? 'first+last name' : 'last name only', filing_uuid: it.filing_uuid, registrant: it.registrant, lobbyist: it.lobbyist, contributor_name: it.contributor_name, payee_name: it.payee_name, honoree_name: it.honoree_name, amount: it.amount, date: it.date, contribution_type: it.contribution_type_display || it.contribution_type });
  }
}
const s = { registrants: regs.length, reportsFetched: perReg.reduce((n, r) => n + r.reports, 0), truncated: perReg.filter((r) => r.truncated).length, contributionItems: items.length,
  nameHits: hits.length, byStrength: hits.reduce((o, h) => ((o[h.strength] = (o[h.strength] || 0) + 1), o), {}),
  membersHit: [...new Set(hits.map((h) => h.member))], registrantsWithHits: [...new Set(hits.map((h) => h.registrant))].length,
  calls: callSummary(), slowest: calls.reduce((x, y) => (y.ms > x.ms ? y : x), { ms: 0 }) };
save('rep-b2-ld203.json', { summary: s, perRegistrant: perReg, hits });
save('rep-b2-ld203-items.json', items);
console.log(JSON.stringify(s, null, 1));
console.log(JSON.stringify(hits.slice(0, 6), null, 1));
