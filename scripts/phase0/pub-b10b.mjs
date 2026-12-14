// B10 step 2: ASCAP's FEC committees (found by the "ASCAP" search): details, 2026 totals, disbursements, receipts.
import { readFileSync } from 'node:fs';
import { fec, save, callSummary, calls, OUT } from './lib.mjs';
const members = JSON.parse(readFileSync(OUT + 'pub-b9-ssju-members.json', 'utf8'));
const out = {};
for (const id of ['C00228296', 'C00179606']) {
  const d = await fec(`committee/${id}/`);
  const t = await fec(`committee/${id}/totals/?cycle=2026`);
  let rows = []; let r = await fec(`schedules/schedule_b/?committee_id=${id}&two_year_transaction_period=2026&per_page=100&sort=-disbursement_date`);
  rows = rows.concat(r.json?.results ?? []);
  while ((r.json?.results?.length ?? 0) === 100 && r.json?.pagination?.last_indexes) { const li = r.json.pagination.last_indexes; r = await fec(`schedules/schedule_b/?committee_id=${id}&two_year_transaction_period=2026&per_page=100&sort=-disbursement_date&last_index=${li.last_index}&last_disbursement_date=${li.last_disbursement_date}`); rows = rows.concat(r.json?.results ?? []); }
  const a = await fec(`schedules/schedule_a/?committee_id=${id}&two_year_transaction_period=2026&per_page=5&sort=-contribution_receipt_date`);
  const c = d.json?.results?.[0] ?? {};
  out[id] = {
    committee: { name: c.name, type: c.committee_type_full, designation: c.designation_full, organization_type: c.organization_type_full, treasurer: c.treasurer_name, city: c.city, state: c.state, cycles: c.cycles, first_file_date: c.first_file_date, last_file_date: c.last_file_date, affiliated: c.affiliated_committee_name },
    totals_2026: (t.json?.results ?? [])[0] ? (({ receipts, disbursements, contributions, individual_contributions, contributions_to_candidates: cc, cash_on_hand_end_period, coverage_end_date }) => ({ receipts, disbursements, contributions, individual_contributions, cash_on_hand_end_period, coverage_end_date }))(t.json.results[0]) : null,
    totals_raw_keys: Object.keys(t.json?.results?.[0] ?? {}).filter((k) => /candidate|contribution/.test(k)),
    disbursements_2026: rows.map((x) => ({ sub_id: x.sub_id, date: x.disbursement_date, amount: x.disbursement_amount, recipient: x.recipient_name, recipient_committee_id: x.recipient_committee_id, desc: x.disbursement_description, memo: x.memo_code, image: x.pdf_url })),
    receipts_2026: { count: a.json?.pagination?.count, sample: (a.json?.results ?? []).map((x) => ({ name: x.contributor_name, employer: x.contributor_employer, amount: x.contribution_receipt_amount, date: x.contribution_receipt_date, image: x.pdf_url })) },
  };
  const recips = new Map(members.flatMap((m) => m.committees.filter((cc) => cc.designation === 'P').map((cc) => [cc.id, m.name])));
  out[id].to_judiciary_members = out[id].disbursements_2026.filter((x) => recips.has(x.recipient_committee_id)).map((x) => ({ ...x, member: recips.get(x.recipient_committee_id) }));
}
save('pub-b10-ascap-fec.json', out);
for (const [id, v] of Object.entries(out)) console.log(id, JSON.stringify(v.committee), JSON.stringify(v.totals_2026), 'disb', v.disbursements_2026.length, 'to SSJU', JSON.stringify(v.to_judiciary_members.map((x) => `${x.date} ${x.member} $${x.amount}`)), 'receipts', v.receipts_2026.count, JSON.stringify(v.receipts_2026.sample.slice(0, 2)), '\n first disb', JSON.stringify(v.disbursements_2026.slice(0, 3)));
console.log(JSON.stringify(callSummary()));
console.log('slowest', [...calls].sort((a, b) => b.ms - a.ms).slice(0, 3).map((c) => `${c.status} ${c.ms}ms ${c.url.slice(0, 140)}`).join('\n'));
