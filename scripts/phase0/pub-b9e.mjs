// B9 step 4 (offline): add the ASCAP fund found in B10 (missed by B9's full-name search) and re-rank.
import { readFileSync } from 'node:fs';
import { save, OUT } from './lib.mjs';
const ranking = JSON.parse(readFileSync(OUT + 'pub-b9-ranking.json', 'utf8'));
const asc = JSON.parse(readFileSync(OUT + 'pub-b10-ascap-fec.json', 'utf8')).C00228296.to_judiciary_members;
const er = (x) => /ERMK|EARMARK/i.test(x.desc ?? '');
const out = ranking.map((m) => {
  const add = asc.filter((x) => x.member === m.member).map((x) => ({ ...x, pac: 'THE ASCAP LEGISLATIVE FUND FOR THE ARTS', pac_id: 'C00228296', client: 'AMERICAN SOCIETY OF COMPOSERS, AUTHORS AND PUBLISHERS (ASCAP)' }));
  const rows = [...m.rows, ...add];
  const net = rows.reduce((a, x) => a + x.amount, 0);
  return { ...m, rows, net, gross: rows.filter((x) => x.amount > 0).reduce((a, x) => a + x.amount, 0), earmarked: rows.filter(er).reduce((a, x) => a + x.amount, 0), pacs: [...new Set(rows.map((x) => x.pac))], n: rows.length };
}).sort((a, b) => a.net - b.net || a.gross - b.gross);
save('pub-b9-ranking-with-ascap.json', out);
out.forEach((m, i) => console.log(`${i + 1}. ${m.member} (${m.party}) net $${m.net} | gross $${m.gross} | earmarked $${m.earmarked} | ${m.n} rows from ${m.pacs.length} PACs${m.has_fec_id ? '' : ' | no FEC ID in congress-legislators'}`));
