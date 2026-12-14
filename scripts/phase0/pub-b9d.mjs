// B9 step 3 (offline): record by-eye vetting of single matches; summarize joins and ranking.
import { readFileSync } from 'node:fs';
import { save, OUT } from './lib.mjs';
const joins = JSON.parse(readFileSync(OUT + 'pub-b9-joins.json', 'utf8'));
const WRONG = { 'ELECTRONIC FRONTIER FOUNDATION': 'Oregon Frontier PAC', 'AMERICAN CIVIL LIBERTIES UNION': 'Civil & Environmental Consultants PAC' };
const ENTITY_DIFFERS = { 'GOOGLE CLIENT SERVICES LLC': 'PAC is Google LLC NETPAC', 'GOOGLE CLIENT SERVICES': 'PAC is Google LLC NETPAC', 'DISNEY WORLDWIDE SERVICES INC': 'PAC is TWDC Enterprises 18 Corp.' };
for (const j of joins) {
  if (WRONG[j.client]) { j.status = 'single match, wrong organization (by eye)'; j.note = WRONG[j.client]; }
  else if (ENTITY_DIFFERS[j.client]) j.note = `name differs from client: ${ENTITY_DIFFERS[j.client]}`;
}
save('pub-b9-joins.json', joins);
const counts = joins.reduce((m, j) => ((m[j.status] = (m[j.status] ?? 0) + 1), m), {});
const disb = JSON.parse(readFileSync(OUT + 'pub-b9-disbursements.json', 'utf8'));
const r = JSON.parse(readFileSync(OUT + 'pub-b9-ranking.json', 'utf8'));
console.log({ distinctClientNames: joins.length, clientIds: joins.reduce((a, j) => a + j.client_ids.length, 0), counts, pacsQueried: disb.length, pacsWithRows: disb.filter((d) => d.rows.length).length, rows: disb.reduce((a, d) => a + d.rows.length, 0) });
for (const m of r.slice(0, 6).concat(r.slice(-3))) console.log(m.member, m.net, m.gross, m.rows.slice(0, 3).map((x) => `${x.date} ${x.pac.slice(0, 40)} -> ${x.recipient} $${x.amount} ${x.desc} ${x.image}`).join(' || '));
