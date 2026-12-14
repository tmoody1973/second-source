// B2 retry: the first full run hit OpenFEC timeouts (504) and the hourly limit (429). Re-run only the ID hop for every
// plausible PAC, with every error kept, plus AnthroPAC's own disbursements (Schedule B) as a cross-check.
import { readFileSync } from 'node:fs';
import { fec, save, callSummary, calls, OUT } from './lib.mjs';
const { members } = JSON.parse(readFileSync(OUT + 'rep-b2-ssju-members.json'));
const { joins } = JSON.parse(readFileSync(OUT + 'rep-b2-fec-joins.json'));
const memberCmtes = members.flatMap((m) => m.committees.filter((c) => ['P', 'A'].includes(c.designation)).map((c) => ({ ...c, member: m.name })));
const byCmte = new Map(memberCmtes.map((c) => [c.committee_id, c.member]));
const chunks = []; for (let i = 0; i < memberCmtes.length; i += 10) chunks.push(memberCmtes.slice(i, i + 10).map((c) => `committee_id=${c.committee_id}`).join('&'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = []; const receipts = [];
const pacs = joins.flatMap((j) => j.plausiblePacs.map((p) => ({ client: j.client, ...p })));
for (const p of pacs) for (const ch of chunks) {
  const r = await fec(`schedules/schedule_a/?${ch}&contributor_id=${p.committee_id}&two_year_transaction_period=2026&per_page=100`); await sleep(400);
  if (r.status !== 200) { errors.push({ pac: p.committee_id, status: r.status, text: r.text }); continue; }
  for (const x of r.json.results) receipts.push({ client: p.client, pac: p.committee_id, pac_name: p.name, recipient: byCmte.get(x.committee_id), committee_id: x.committee_id, amount: x.contribution_receipt_amount, date: x.contribution_receipt_date, sub_id: x.sub_id, pdf_url: x.pdf_url });
}
const b = await fec('schedules/schedule_b/?committee_id=C00946111&two_year_transaction_period=2026&per_page=100&sort=-disbursement_date');
const anthropacOut = (b.json?.results || []).map((x) => ({ recipient_name: x.recipient_name, recipient_committee_id: x.recipient_committee_id, amount: x.disbursement_amount, date: x.disbursement_date, judiciaryMember: byCmte.get(x.recipient_committee_id) || null }));
const s = { pacsChecked: pacs.length, callsMade: pacs.length * chunks.length + 1, errors: errors.length, receipts: receipts.length,
  byClient: Object.fromEntries([...new Set(receipts.map((r) => r.client))].map((c) => [c, { n: receipts.filter((r) => r.client === c).length, total: receipts.filter((r) => r.client === c).reduce((a, r) => a + r.amount, 0), members: [...new Set(receipts.filter((r) => r.client === c).map((r) => r.recipient))] }])),
  anthropacScheduleB: { status: b.status, count: b.json?.pagination?.count, toJudiciaryMemberCommittees: anthropacOut.filter((x) => x.judiciaryMember) },
  calls: callSummary(), slowest: calls.reduce((x, y) => (y.ms > x.ms ? y : x), { ms: 0 }) };
save('rep-b2-fec-retry.json', { summary: s, errors, receipts, anthropacOut });
console.log(JSON.stringify(s, null, 1));
console.log(anthropacOut.filter((x) => /SCHIFF|PADILLA|COONS|MOODY/i.test(x.recipient_name)));
