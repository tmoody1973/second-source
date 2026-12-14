// C1: the bill node record (Congress.gov) and any House companion.
import { congress, save, callSummary } from './lib.mjs';
const b = await congress('bill/119/s/1367');
const rel = await congress('bill/119/s/1367/relatedbills');
const com = await congress('bill/119/s/1367/committees');
save('rep-c-bill-s1367.json', { bill: b.json, relatedbills: rel.json, committees: com.json });
const x = b.json?.bill;
console.log(b.status, b.ms, x?.title, x?.introducedDate, x?.sponsors?.map((s) => s.fullName), x?.latestAction);
console.log(rel.status, rel.ms, JSON.stringify(rel.json?.relatedBills?.map((r) => ({ t: r.type, n: r.number, title: r.title, rel: r.relationshipDetails })), null, 0));
console.log(com.status, com.ms, JSON.stringify(com.json?.committees?.map((c) => ({ n: c.name, sys: c.systemCode, a: c.activities })), null, 0));
console.log(JSON.stringify(callSummary()));
