// B11: ASCAP's 2026 lobbying spend beside peers. Peer group from records; toolkit-style median/MAD per (registrant, filing_type).
import { readFileSync } from 'node:fs';
import { ldaAll, save, callSummary, calls, OUT } from './lib.mjs';
const isAscap = (n) => /COMPOSERS,? AUTHORS/i.test(n);
const amt = (f) => (f.income != null ? Number(f.income) : f.expenses != null ? Number(f.expenses) : null);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const mad = (xs) => { const m = median(xs); return median(xs.map((x) => Math.abs(x - m))); };
const pct = (xs, x) => Math.round((100 * xs.filter((v) => v <= x).length) / xs.length);
const PERIOD = { first_quarter: 'Q1', second_quarter: 'Q2', third_quarter: 'Q3', fourth_quarter: 'Q4' };
// latest-posted report per registrant/client/period (amendments replace originals)
const latest = (fs) => { const m = new Map(); for (const f of fs) { if (!PERIOD[f.filing_period] || ['RR', 'RA'].includes(f.filing_type)) continue; const k = `${f.registrant.id}|${f.client.id}|${f.filing_year}|${f.filing_period}`; const p = m.get(k); if (!p || f.dt_posted > p.dt_posted) m.set(k, f); } return [...m.values()]; };
// Peer group 1: 2026 reports naming a NO FAKES bill (B8), outside firms only (income), like ASCAP's.
const b8 = latest(JSON.parse(readFileSync(OUT + 'pub-b8-filings.json', 'utf8')).filter((f) => f.filing_year === 2026));
const peer1 = {};
for (const q of ['first_quarter', 'second_quarter', 'third_quarter']) {
  const rows = b8.filter((f) => f.filing_period === q && f.income != null);
  const xs = rows.map(amt); const asc = rows.filter((f) => isAscap(f.client.name));
  peer1[PERIOD[q]] = { n: rows.length, median: median(xs), mad: mad(xs), max: Math.max(...xs), ascap: asc.map((f) => ({ registrant: f.registrant.name, client: f.client.name, income: amt(f), percentile: pct(xs, amt(f)), uuid: f.filing_uuid })) };
}
// Peer group 2: 2026 AI-mention reports with a Copyright/Patent/Trademark (CPT) activity, outside firms.
const ai = latest(JSON.parse(readFileSync(OUT + 'ai-filings-2026-ordered.json', 'utf8')).filter((f) => f.lobbying_activities.some((a) => a.general_issue_code === 'CPT')));
const peer2 = {};
for (const q of ['first_quarter', 'second_quarter', 'third_quarter']) {
  const rows = ai.filter((f) => f.filing_period === q && f.income != null); const xs = rows.map(amt);
  peer2[PERIOD[q]] = { n: rows.length, median: median(xs), mad: mad(xs), ascap: rows.filter((f) => isAscap(f.client.name)).map((f) => ({ registrant: f.registrant.name, income: amt(f), percentile: pct(xs, amt(f)) })) };
}
// Toolkit-style screen: each ASCAP registrant's 2026 reports, median/MAD per (registrant, filing_type).
const regs = { 'CAPITOL DOME ADVOCACY': null, 'THORN RUN PARTNERS': null, 'RADIUS ADVOCACY, LLC': null };
const b10 = JSON.parse(readFileSync(OUT + 'pub-b10-ascap.json', 'utf8'));
for (const fs of Object.values(b10.filings)) for (const f of fs) if (f.filing_year === 2026 && f.registrant.name in regs) regs[f.registrant.name] = f.registrant.id;
const screen = {};
for (const [name, id] of Object.entries(regs)) {
  const { rows } = await ldaAll(`filings/?registrant_id=${id}&filing_year=2026&page_size=25`);
  save(`pub-b11-registrant-${id}.json`, rows);
  const byType = {};
  for (const f of rows) { if (amt(f) == null || ['RR', 'RA'].includes(f.filing_type)) continue; (byType[f.filing_type] ??= []).push(f); }
  screen[name] = Object.fromEntries(Object.entries(byType).map(([t, fs]) => {
    const xs = fs.map(amt); const m = median(xs); const d = mad(xs);
    return [t, { n: fs.length, median: m, mad: d, ascap: fs.filter((f) => isAscap(f.client.name)).map((f) => ({ income: amt(f), robust_z: d ? +((amt(f) - m) / (1.4826 * d)).toFixed(2) : null, uuid: f.filing_uuid })) }];
  }));
  screen[name].registrant_id = id; screen[name].filings_2026 = rows.length;
}
const result = { peer1_nofakes_outside_firms: peer1, peer2_ai_cpt_outside_firms: peer2, toolkit_screen_registrant_filing_type: screen };
save('pub-b11-peers.json', result);
console.log(JSON.stringify(result, null, 1));
console.log(JSON.stringify(callSummary()));
console.log('slowest', [...calls].sort((a, b) => b.ms - a.ms).slice(0, 2).map((c) => `${c.ms}ms ${c.url}`).join('\n'));
