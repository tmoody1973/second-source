// Throwaway Phase 0 helpers. Keys are read from the environment and never printed.
import { mkdirSync, writeFileSync } from 'node:fs';

export const env = process.env;
export const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const SECRET_KEYS = ['LDA_API_KEY', 'FEC_API_KEY', 'CONGRESS_API_KEY', 'GOVINFO_API_KEY', 'EXA_API_KEY', 'AI_GATEWAY_API_KEY', 'OPENUI_CLOUD_API_KEY'];
export function redact(text) {
  let s = String(text);
  for (const k of SECRET_KEYS) if (env[k]) s = s.split(env[k]).join(`<${k}>`);
  return s.replace(/api_key=[^&"\s]+/g, 'api_key=<KEY>');
}

export const calls = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// GET or POST JSON with timing; every call is logged (redacted) to `calls`.
export async function getJson(url, { headers = {}, method = 'GET', body, label = '' } = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const started = Date.now();
    const res = await fetch(url, { method, headers, body });
    const ms = Date.now() - started;
    const text = await res.text();
    if (res.status === 429 && attempt < 2) { await sleep(5000 * (attempt + 1)); continue; }
    let json = null;
    try { json = JSON.parse(text); } catch {}
    calls.push({ label, url: redact(url), status: res.status, ms });
    return { ok: res.ok, status: res.status, ms, json, text: redact(text.slice(0, 400)) };
  }
}

export const lda = (path) => getJson(`https://lda.gov/api/v1/${path}`, { headers: { Authorization: `Token ${env.LDA_API_KEY}` }, label: 'lda' });
export const fec = (path) => getJson(`https://api.open.fec.gov/v1/${path}${path.includes('?') ? '&' : '?'}api_key=${env.FEC_API_KEY}`, { label: 'fec' });
export const congress = (path) => getJson(`https://api.congress.gov/v3/${path}${path.includes('?') ? '&' : '?'}format=json&api_key=${env.CONGRESS_API_KEY}`, { label: 'congress' });

// Page through an lda.gov list endpoint (25 per page cap), de-duplicating by filing_uuid.
export async function ldaAll(path, maxPages = 400) {
  const seen = new Map();
  let next = `https://lda.gov/api/v1/${path}`;
  let pages = 0;
  while (next && pages < maxPages) {
    const r = await getJson(next, { headers: { Authorization: `Token ${env.LDA_API_KEY}` }, label: 'lda-page' });
    if (!r.ok) throw new Error(`lda ${r.status}: ${r.text}`);
    for (const row of r.json.results) seen.set(row.filing_uuid ?? row.url, row);
    next = r.json.next; pages++;
    await sleep(520); // stay under 120 requests a minute
  }
  return { rows: [...seen.values()], pages, truncated: Boolean(next) };
}

export function save(name, data) {
  writeFileSync(OUT + name, redact(typeof data === 'string' ? data : JSON.stringify(data, null, 2)));
}

export function callSummary() {
  const by = {};
  for (const c of calls) {
    const k = c.label || 'other';
    by[k] ??= { n: 0, totalMs: 0, maxMs: 0, over3s: 0 };
    by[k].n++; by[k].totalMs += c.ms; by[k].maxMs = Math.max(by[k].maxMs, c.ms); if (c.ms > 3000) by[k].over3s++;
  }
  return by;
}
