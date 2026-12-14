// C3: redraw the saved path from out/rep-c-path.json alone. Network is disabled: any fetch throws.
import { readFileSync } from 'node:fs';
globalThis.fetch = () => { throw new Error('network used during replay'); };
const path = JSON.parse(readFileSync(new URL('./out/rep-c-path.json', import.meta.url)));
const byId = new Map(path.nodes.map((n) => [n.id, n]));
let ok = true;
for (const [i, l] of path.links.entries()) {
  const from = byId.get(l.from), to = byId.get(l.to), r = l.record;
  const complete = from && to && r?.filing_uuid && r?.filing_document_url && l.style === 'solid';
  ok &&= Boolean(complete);
  console.log(`step ${i + 1}: [${from?.label}] --${l.label}--> [${to?.label}]`);
  console.log(`        record ${r?.filing_uuid} ${r?.filing_document_url}${r?.covered_position ? `\n        covered position: ${r.covered_position}` : ''}`);
}
// C5: every label is a record type plus a date or an amount, and uses no motive words.
const MOTIVE = /\b(for|against|support|oppose|influence|bought|pay(ing)? for|reward|favor|push(ed)?|in exchange)\b/i;
const c5 = path.links.map((l) => ({ label: l.label, recordType: /^LD-2 /.test(l.label), dateOrAmount: /\$\d|\d{4}-\d{2}-\d{2}|Quarter \d{4}/.test(l.label), motiveWord: (l.label.match(MOTIVE) || [null])[0] }));
console.log(JSON.stringify({ nodes: path.nodes.length, links: path.links.length, allLinksHaveFiling: ok, c5 }, null, 1));
if (!ok || c5.some((c) => !c.recordType || !c.dateOrAmount || c.motiveWord)) process.exit(1);
