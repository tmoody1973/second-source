// B1 check: is each RR client new to lobbying, or did the same client name file in 2025? (client_name filter)
import { readFileSync } from 'node:fs';
import { lda, save, callSummary, calls, OUT } from './lib.mjs';
const list = JSON.parse(readFileSync(OUT + 'rep-b1-list.json'));
const names = [...new Set(list.map((x) => x.client.trim().toUpperCase()))];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const base = await lda('filings/?filing_year=2025&page_size=1'); // unfiltered 2025 count, to prove the filter applies
for (const n of names) {
  const r = await lda(`filings/?filing_year=2025&page_size=25&client_name=${encodeURIComponent(n)}`);
  const res = r.json?.results ?? [];
  const exact = res.filter((f) => f.client?.name?.trim().toUpperCase() === n);
  out.push({ client: n, status: r.status, apiCount2025: r.json?.count, exactNameRowsOnFirstPage: exact.length,
    otherNamesOnFirstPage: [...new Set(res.map((f) => f.client?.name).filter((x) => x?.trim().toUpperCase() !== n))].slice(0, 5),
    sample2025: exact[0] ? { filing_uuid: exact[0].filing_uuid, filing_type: exact[0].filing_type, registrant: exact[0].registrant?.name } : null });
  await sleep(520);
}
const s = {
  unfiltered2025: base.json.count, distinctClientNames: names.length,
  noRecords2025: out.filter((o) => o.apiCount2025 === 0).length,
  exactName2025: out.filter((o) => o.exactNameRowsOnFirstPage > 0).length,
  onlyOtherNames2025: out.filter((o) => o.apiCount2025 > 0 && o.exactNameRowsOnFirstPage === 0).length,
  calls: callSummary(), slowest: calls.reduce((a, c) => (c.ms > a.ms ? c : a), { ms: 0 }),
};
save('rep-b1-prior2025.json', { summary: s, rows: out });
console.log(JSON.stringify(s, null, 1));
console.log(JSON.stringify(out.filter((o) => o.exactNameRowsOnFirstPage > 0).slice(0, 4), null, 1));
console.log(JSON.stringify(out.filter((o) => o.apiCount2025 > 0 && o.exactNameRowsOnFirstPage === 0).slice(0, 3), null, 1));
