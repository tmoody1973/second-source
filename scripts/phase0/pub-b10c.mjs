// B10 step 3: is the 2026 disbursement list for the ASCAP fund complete? Check the count.
import { fec, save } from './lib.mjs';
const r = await fec(`schedules/schedule_b/?committee_id=C00228296&two_year_transaction_period=2026&per_page=1`);
save('pub-b10-ascap-fec-count.json', { status: r.status, ms: r.ms, pagination: r.json?.pagination });
console.log(r.status, r.ms, JSON.stringify(r.json?.pagination));
