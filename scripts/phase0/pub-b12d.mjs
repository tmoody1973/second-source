// B12 step 4 (offline): exact-date tie-break, and the reverse direction (FEC rows Jan-Jun 2026 with no LD-203 item).
import { readFileSync } from 'node:fs';
import { save, OUT } from './lib.mjs';
const m = JSON.parse(readFileSync(OUT + 'pub-b12-matches.json', 'utf8'));
const fr = JSON.parse(readFileSync(OUT + 'pub-b12-fec-schedule-a.json', 'utf8'));
for (const r of m) if (r.status.startsWith('ambiguous')) { const ex = r.fec.filter((f) => f.date === r.ld203.date); if (ex.length === 1) { r.status_after_exact_date = 'matched'; r.fec_exact = ex; } }
const used = new Set(m.flatMap((r) => (r.fec_exact ?? r.fec).map((f) => f.sub_id)));
const reverse = Object.entries(fr).flatMap(([name, v]) => v.rows.filter((x) => x.date >= '2026-01-01' && x.date <= '2026-06-30' && !used.has(x.sub_id)).map((x) => ({ lobbyist: name, ...x, conduit_or_memo: /WINRED|ACTBLUE/.test(x.committee ?? '') || /EARMARK/i.test(x.memo ?? ''), refund: x.amount < 0 })));
save('pub-b12-reverse.json', reverse);
const t = m.reduce((a, r) => { const s = r.status_after_exact_date ?? r.status; a[s] = (a[s] ?? 0) + 1; return a; }, {});
console.log('LD-203 items after exact-date tie-break', t);
console.log('FEC rows Jan-Jun 2026 not on any LD-203 item', reverse.length, 'of which conduit/earmark memo', reverse.filter((x) => x.conduit_or_memo).length, 'refunds', reverse.filter((x) => x.refund).length);
for (const x of reverse.filter((x) => !x.conduit_or_memo && !x.refund)) console.log('  ', x.lobbyist, x.date, x.amount, x.committee, x.city, x.state, x.employer);
