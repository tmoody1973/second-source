// B2 gap fill: Meta's PAC search was lost to a 429 in the second run (run 1 found C00502906). ID hop for that PAC only.
import { readFileSync } from 'node:fs';
import { fec, save, callSummary, OUT } from './lib.mjs';
const { members } = JSON.parse(readFileSync(OUT + 'rep-b2-ssju-members.json'));
const mc = members.flatMap((m) => m.committees.filter((c) => ['P', 'A'].includes(c.designation)).map((c) => ({ ...c, member: m.name })));
const by = new Map(mc.map((c) => [c.committee_id, c.member]));
const out = []; const errors = [];
for (let i = 0; i < mc.length; i += 10) {
  const r = await fec(`schedules/schedule_a/?${mc.slice(i, i + 10).map((c) => `committee_id=${c.committee_id}`).join('&')}&contributor_id=C00502906&two_year_transaction_period=2026&per_page=100`);
  if (r.status !== 200) { errors.push({ status: r.status, text: r.text }); continue; }
  out.push(...r.json.results.map((x) => ({ recipient: by.get(x.committee_id), committee_id: x.committee_id, amount: x.contribution_receipt_amount, date: x.contribution_receipt_date, sub_id: x.sub_id })));
}
save('rep-b2-fec-meta.json', { pac: 'C00502906 META PLATFORMS, INC. PAC', receipts: out, errors, calls: callSummary() });
console.log(JSON.stringify({ n: out.length, total: out.reduce((a, r) => a + r.amount, 0), errors: errors.length, out }, null, 1));
