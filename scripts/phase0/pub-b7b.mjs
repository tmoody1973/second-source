// B7 check: the filing names "H.R.10550"; filings carry no Congress number. Which Congress has that bill?
import { congress, save } from './lib.mjs';
const out = {};
for (const c of [118, 119]) { const r = await congress(`bill/${c}/hr/10550`); out[c] = { status: r.status, ms: r.ms, title: r.json?.bill?.title, introduced: r.json?.bill?.introducedDate, latest: r.json?.bill?.latestAction }; }
save('pub-b7-hr10550.json', out); console.log(JSON.stringify(out, null, 1));
