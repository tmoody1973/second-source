// Second OpenFEC pass: API record for every committee reached from LD-203 `pacs`, plus the Paramount / Skydance name history.
import { readFileSync, writeFileSync } from 'node:fs';
import { fec, redact, callSummary } from '../lib.mjs';

const OUT = new URL('./out/', import.meta.url).pathname;
const joined = JSON.parse(readFileSync(OUT + 'joined.json'));
const have = JSON.parse(readFileSync(OUT + 'fec.json')).api;
const ids = [...new Set(joined.rows.flatMap((r) => r.pacs_to_fec.flatMap((x) => x.fec.map((f) => f.id))))].filter((i) => !(i in have));
const api = {};
const errs = [];
for (let i = 0; i < ids.length; i += 10) {
  const r = await fec(`committees/?${ids.slice(i, i + 10).map((x) => `committee_id=${x}`).join('&')}&per_page=20`);
  if (!r.ok) { errs.push({ group: i / 10, status: r.status }); continue; }
  for (const c of r.json.results) api[c.committee_id] = { name: c.name, affiliated_committee_name: c.affiliated_committee_name,
    designation: c.designation, organization_type: c.organization_type, committee_type: c.committee_type };
}
const missing = ids.filter((i) => !(i in api));
const hist = await fec('committee/C00167759/history/?per_page=20&sort=-cycle');
const para = await fec('committees/?q=Paramount&per_page=20');
writeFileSync(OUT + 'fec2.json', redact(JSON.stringify({
  asked: ids, api, missing, errs,
  skydance_history: hist.ok ? hist.json.results.map((h) => ({ cycle: h.cycle, name: h.name, affiliated_committee_name: h.affiliated_committee_name })) : { failed: hist.status },
  q_paramount: para.ok ? para.json.results.map((c) => ({ id: c.committee_id, name: c.name, cycles: c.cycles, affiliated: c.affiliated_committee_name })) : { failed: para.status },
}, null, 2)));
console.log(JSON.stringify({ summary: callSummary(), asked: ids.length, got: Object.keys(api).length, missing, errs }));
