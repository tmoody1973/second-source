// B6: how did S. 1367 move, and who was involved? Congress.gov + GovInfo.
import { congress, getJson, env, save, callSummary, calls } from './lib.mjs';
const base = 'bill/119/s/1367';
const out = {};
for (const sub of ['', '/actions?limit=250', '/cosponsors?limit=250', '/committees', '/relatedbills', '/titles', '/text']) {
  const r = await congress(base + sub);
  out[sub || 'bill'] = { status: r.status, ms: r.ms, json: r.json };
}
// GovInfo full-text search for a House companion
const gq = { query: 'collection:BILLS AND congress:119 AND "NO FAKES"', pageSize: 25, offsetMark: '*', sorts: [{ field: 'score', sortOrder: 'DESC' }] };
const g = await getJson(`https://api.govinfo.gov/search?api_key=${env.GOVINFO_API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(gq), label: 'govinfo' });
out.govinfo = { status: g.status, ms: g.ms, query: gq, json: g.json, text: g.ok ? undefined : g.text };
// Follow each related House bill
const rel = out['/relatedbills'].json?.relatedBills ?? [];
for (const b of rel) {
  const p = `bill/${b.congress}/${b.type.toLowerCase()}/${b.number}`;
  for (const sub of ['', '/actions?limit=250', '/cosponsors?limit=250', '/committees']) {
    const r = await congress(p + sub);
    out[p + sub] = { status: r.status, ms: r.ms, json: r.json };
  }
}
save('pub-b6-s1367.json', out);
console.log(JSON.stringify(callSummary()));
console.log(calls.map((c) => `${c.status} ${c.ms}ms ${c.url}`).join('\n'));
