// Throwaway Phase 0 (mdl): tables from out/mdl-results.json and the saved replies, plus two extra checks:
// (a) does each solid link's record actually name both endpoints? (b) how much of an edit-mode patch is unchanged re-emission?
import { readFileSync, writeFileSync } from 'node:fs';
import { cache, parser } from './library.mjs';

const OUT = new URL('../out/', import.meta.url).pathname;
const R = JSON.parse(readFileSync(OUT + 'mdl-results.json', 'utf8'));
const byId = new Map(cache.map((r) => [r.filing_uuid, JSON.stringify(r).toLowerCase().replace(/[^a-z0-9 ]/g, ' ')]));
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const reply = (r, suffix = '') => readFileSync(`${OUT}mdl-replies/${r.model.replace('/', '_')}_r${r.run}_${r.req}${suffix}.txt`, 'utf8');
function elements(n, acc = []) {
  if (Array.isArray(n)) n.forEach((x) => elements(x, acc));
  else if (n && typeof n === 'object') { if (n.typeName) acc.push(n); Object.values(n.props ?? n).forEach((v) => elements(v, acc)); }
  return acc;
}
// ponytail: loose label match (first two words of the label inside the record text); a miss is flagged for a human look, not proof of error.
const named = (label, rec) => { const w = norm(label).replace(/^(rep|sen|the) /, '').split(' ').slice(0, 2).join(' '); return rec.replace(/\s+/g, ' ').includes(w); };
const stmts = (t) => new Map(t.split('\n').map((l) => l.match(/^(\w+)\s*=\s*(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]));

const misses = [];
for (const r of R.filter((x) => !x.error)) {
  const text = r.req === '3-deeper' ? reply(r, '-merged') : reply(r);
  const els = elements(parser().parse(text).root);
  const nodes = new Map(els.filter((e) => e.typeName === 'MapNode').map((e) => [e.props.id, e.props.label]));
  r.solidChecked = 0; r.solidMiss = 0;
  for (const l of els.filter((e) => e.typeName === 'MapLink' && e.props.solid)) {
    const rec = byId.get(l.props.recordId); r.solidChecked++;
    const bad = [l.props.from, l.props.to].filter((id) => !nodes.has(id) || !rec || !named(nodes.get(id), rec));
    if (bad.length) { r.solidMiss++; misses.push(`${r.model} r${r.run} ${r.req}: ${l.props.from} -> ${l.props.to} cites ${l.props.recordId}; endpoint not named in that record: ${bad.map((b) => nodes.get(b) ?? `(${b}: no such node)`).join(', ')}`); }
  }
  if (r.req === '3-deeper') {
    const prev = stmts(reply({ ...r, req: '1-reporter' })), patch = stmts(reply(r));
    r.patchUnchanged = [...patch].filter(([k, v]) => prev.get(k) === v).length;
    r.prevStatements = prev.size;
  }
}

const avg = (xs) => (xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(4) : null);
const lines = ['| Model | Run | Request | Valid | First token s | First statement s | First MapNode s | Total s | Tokens in/out (reasoning) | Cost $ (gateway) | Unknown record IDs | Nodes | Links (solid) | Solid links whose record does not name both ends | NoRecords |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
for (const r of R) lines.push(r.error ? `| ${r.model} | ${r.run} | ${r.req} | ${r.error} |` :
  `| ${r.model} | ${r.run} | ${r.req} | ${r.req === '3-deeper' ? `merged ${r.mergedValid}` : r.valid} | ${r.firstTokenS} | ${r.firstStatementS} | ${r.firstMapNodeS ?? (r.run === 3 ? 'none' : 'not measured')} | ${r.totalS} | ${r.usage.prompt_tokens}/${r.usage.completion_tokens} (${r.usage.completion_tokens_details?.reasoning_tokens ?? '?'}) | ${r.usage.cost.toFixed(4)} | ${r.unknownRecordIds.length} | ${r.nodes} | ${r.links} (${r.solidLinks}) | ${r.solidMiss}/${r.solidChecked} | ${r.noRecords} |`);
lines.push('', '| Model | Replies | Valid | Unknown IDs | Median first token s | Median total s | Mean cost $ | Mean cost first answer (req 1-2) $ | Mean cost tap (req 3) $ | Total spend $ |', '|---|---|---|---|---|---|---|---|---|---|');
const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
let spend = 0;
for (const m of [...new Set(R.map((r) => r.model))]) {
  const rs = R.filter((r) => r.model === m && !r.error); const costs = rs.map((r) => r.usage.cost); spend += costs.reduce((a, b) => a + b, 0);
  lines.push(`| ${m} | ${rs.length} | ${rs.filter((r) => (r.req === '3-deeper' ? r.mergedValid : r.valid)).length} | ${rs.reduce((a, r) => a + r.unknownRecordIds.length, 0)} | ${med(rs.map((r) => r.firstTokenS))} | ${med(rs.map((r) => r.totalS))} | ${avg(costs)} | ${avg(rs.filter((r) => /^[12]-/.test(r.req)).map((r) => r.usage.cost))} | ${avg(rs.filter((r) => r.req === '3-deeper').map((r) => r.usage.cost))} | ${costs.reduce((a, b) => a + b, 0).toFixed(4)} |`);
}
lines.push('', `Total model-test spend (gateway-reported usage.cost): $${spend.toFixed(4)}`, '', '### Edit-mode patches (request 3)', '| Model | Run | Tapped node | Patch statements | Unchanged re-emitted | Request 1 statements | Patch valid alone | Merged valid |', '|---|---|---|---|---|---|---|---|');
for (const r of R.filter((x) => x.req === '3-deeper' && !x.error)) lines.push(`| ${r.model} | ${r.run} | ${r.tappedNode.label} | ${r.patchStatements} | ${r.patchUnchanged} | ${r.prevStatements} | ${r.patchValidAlone} | ${r.mergedValid} |`);
lines.push('', '### Solid links whose cited record does not name an endpoint (loose text match; review by hand)', ...(misses.length ? misses.map((m) => `- ${m}`) : ['- none']));
writeFileSync(OUT + 'mdl-summary.md', lines.join('\n') + '\n');
console.log(lines.join('\n'));
