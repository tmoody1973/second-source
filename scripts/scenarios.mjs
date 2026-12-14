// Phase 0, Part A: does each source answer?
// Run: node --env-file=.env.local scripts/scenarios.mjs
// Needs Node 20.6 or later. No dependencies.
//
// STATUS: syntax-checked only. This script has never been run.
// Only the lda.gov filters were confirmed earlier (December 12, 2026).
// The FEC, Congress.gov, GovInfo and Exa calls are written from memory:
// if one fails, check that service's documentation, fix the call, and note the change
// in docs/SCENARIO-RESULTS.md. A failing call here is a finding, not a blocker.

const env = process.env;
const results = [];

function record(id, name, status, detail) {
  results.push({ id, name, status, detail });
  console.log(`${status.padEnd(5)} ${id.padEnd(4)} ${name}\n      ${detail}`);
}

async function getJson(url, headers = {}, init = {}) {
  const started = Date.now();
  const res = await fetch(url, { headers, ...init });
  const ms = Date.now() - started;
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { ok: res.ok, status: res.status, ms, body, text: text.slice(0, 300) };
}

// Find every value stored under a given key, at any depth.
function collect(value, key, found = []) {
  if (Array.isArray(value)) {
    for (const item of value) collect(item, key, found);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k === key) found.push(v);
      collect(v, key, found);
    }
  }
  return found;
}

async function attempt(id, name, fn) {
  try {
    await fn();
  } catch (err) {
    record(id, name, 'FAIL', `threw: ${err.message}`);
  }
}

function needs(id, name, variable) {
  if (!env[variable]) {
    record(id, name, 'SKIP', `${variable} is not set`);
    return false;
  }
  return true;
}

// ---------- lda.gov ----------
const LDA = 'https://lda.gov/api/v1';
const ldaHeaders = env.LDA_API_KEY ? { Authorization: `Token ${env.LDA_API_KEY}` } : {};
const AI = 'filing_year=2026&filing_specific_lobbying_issues=artificial+intelligence';
let ldaAllCount = null;
let ldaAiPage = null;

await attempt('A1', 'lda.gov: 2026 filings mentioning artificial intelligence', async () => {
  const r = await getJson(`${LDA}/filings/?${AI}&page_size=25`, ldaHeaders);
  ldaAiPage = r.body;
  const count = r.body?.count;
  if (r.ok && count > 0) record('A1', 'lda.gov AI filings', 'PASS', `count ${count} (was 3,987 on Dec 12), ${r.ms} ms`);
  else record('A1', 'lda.gov AI filings', 'FAIL', `status ${r.status}, body ${r.text}`);
});

await attempt('A2', 'lda.gov: new registrations only', async () => {
  const r = await getJson(`${LDA}/filings/?${AI}&filing_type=RR&page_size=25`, ldaHeaders);
  const count = r.body?.count;
  const all = ldaAiPage?.count ?? Infinity;
  if (r.ok && count > 0 && count < all) {
    const clients = [...new Set((r.body.results ?? []).map((f) => f.client?.name).filter(Boolean))].slice(0, 8);
    record('A2', 'lda.gov new registrations', 'PASS', `count ${count} (was 290 on Dec 12); first clients: ${clients.join('; ')}`);
  } else record('A2', 'lda.gov new registrations', 'FAIL', `status ${r.status}, count ${count}, body ${r.text}`);
});

await attempt('A3', 'lda.gov: past government jobs are populated', async () => {
  const positions = collect(ldaAiPage?.results ?? [], 'covered_position').filter((p) => typeof p === 'string' && p.trim());
  const filings = new Set((ldaAiPage?.results ?? []).map((f) => f.filing_uuid)).size;
  if (positions.length > 0) record('A3', 'lda.gov covered positions', 'PASS', `${positions.length} non-empty in ${filings} distinct filings; e.g. "${positions[0].slice(0, 80)}"`);
  else record('A3', 'lda.gov covered positions', 'FAIL', 'no non-empty covered_position found in the first page');
});

await attempt('A4', "lda.gov: lobbyists' own donation reports", async () => {
  const r = await getJson(`${LDA}/contributions/?filing_year=2026&page_size=5`, ldaHeaders);
  if (r.ok && r.body?.count > 0) record('A4', 'lda.gov contributions', 'PASS', `count ${r.body.count}, ${r.ms} ms; keys: ${Object.keys(r.body.results?.[0] ?? {}).join(', ')}`);
  else record('A4', 'lda.gov contributions', 'FAIL', `status ${r.status}, body ${r.text} (this failed once before with a server error)`);
});

await attempt('A5', 'lda.gov: an unknown filter is silently ignored', async () => {
  const plain = await getJson(`${LDA}/filings/?filing_year=2026&page_size=1`, ldaHeaders);
  const bogus = await getJson(`${LDA}/filings/?filing_year=2026&not_a_real_filter=1&page_size=1`, ldaHeaders);
  ldaAllCount = plain.body?.count;
  if (plain.ok && bogus.ok && plain.body?.count === bogus.body?.count) record('A5', 'lda.gov unknown filter', 'PASS', `both return ${plain.body.count}: always compare counts after adding a filter`);
  else record('A5', 'lda.gov unknown filter', 'FAIL', `plain ${plain.status}/${plain.body?.count}, bogus ${bogus.status}/${bogus.body?.count}`);
});

// ---------- OpenFEC (unverified) ----------
await attempt('A6', 'OpenFEC: search committees by name', async () => {
  if (!needs('A6', 'OpenFEC committees', 'FEC_API_KEY')) return;
  const r = await getJson(`https://api.open.fec.gov/v1/committees/?q=technology&per_page=5&api_key=${env.FEC_API_KEY}`);
  const rows = r.body?.results ?? [];
  if (r.ok && rows.length > 0) record('A6', 'OpenFEC committees', 'PASS', `${rows.length} rows, ${r.ms} ms; first: ${rows[0].name} (${rows[0].committee_id})`);
  else record('A6', 'OpenFEC committees', 'FAIL', `status ${r.status}, body ${r.text}`);
});

// ---------- Congress.gov (unverified) ----------
await attempt('A7', 'Congress.gov: bills in the current Congress', async () => {
  if (!needs('A7', 'Congress.gov bills', 'CONGRESS_API_KEY')) return;
  const r = await getJson(`https://api.congress.gov/v3/bill/119?format=json&limit=5&api_key=${env.CONGRESS_API_KEY}`);
  const rows = r.body?.bills ?? [];
  if (r.ok && rows.length > 0) record('A7', 'Congress.gov bills', 'PASS', `${rows.length} rows, ${r.ms} ms; first: ${rows[0].type} ${rows[0].number} ${String(rows[0].title).slice(0, 60)}`);
  else record('A7', 'Congress.gov bills', 'FAIL', `status ${r.status}, body ${r.text}`);
});

await attempt('A8', 'Congress.gov: one member record', async () => {
  if (!needs('A8', 'Congress.gov member', 'CONGRESS_API_KEY')) return;
  const list = await getJson(`https://api.congress.gov/v3/member?format=json&limit=1&currentMember=true&api_key=${env.CONGRESS_API_KEY}`);
  const first = list.body?.members?.[0];
  if (!list.ok || !first) return record('A8', 'Congress.gov member', 'FAIL', `status ${list.status}, body ${list.text}`);
  const detail = await getJson(`https://api.congress.gov/v3/member/${first.bioguideId}?format=json&api_key=${env.CONGRESS_API_KEY}`);
  const portrait = collect(detail.body, 'imageUrl')[0] ?? collect(list.body, 'imageUrl')[0];
  const keys = Object.keys(detail.body?.member ?? {});
  const hasCommittees = keys.some((k) => /committee/i.test(k));
  record('A8', 'Congress.gov member', detail.ok ? 'PASS' : 'FAIL', `portrait link: ${portrait ? 'yes' : 'NO'}; committee data on the record: ${hasCommittees ? 'yes' : 'NO, plan for congress-legislators'}; fields: ${keys.join(', ')}`);
});

// ---------- GovInfo (unverified) ----------
await attempt('A9', 'GovInfo: list collections', async () => {
  if (!needs('A9', 'GovInfo collections', 'GOVINFO_API_KEY')) return;
  const r = await getJson(`https://api.govinfo.gov/collections?api_key=${env.GOVINFO_API_KEY}`);
  const rows = r.body?.collections ?? [];
  if (r.ok && rows.length > 0) record('A9', 'GovInfo collections', 'PASS', `${rows.length} collections, ${r.ms} ms`);
  else record('A9', 'GovInfo collections', 'FAIL', `status ${r.status}, body ${r.text}`);
});

// ---------- Exa (unverified) ----------
await attempt('A10', 'Exa: one search', async () => {
  if (!needs('A10', 'Exa search', 'EXA_API_KEY')) return;
  const r = await getJson('https://api.exa.ai/search', { 'x-api-key': env.EXA_API_KEY, 'content-type': 'application/json' }, {
    method: 'POST',
    body: JSON.stringify({ query: 'lobbying on artificial intelligence legislation 2026', numResults: 3 }),
  });
  const rows = r.body?.results ?? [];
  if (r.ok && rows.length > 0) record('A10', 'Exa search', 'PASS', `${rows.length} results, ${r.ms} ms; first: ${rows[0].title} ${rows[0].url}`);
  else record('A10', 'Exa search', 'FAIL', `status ${r.status}, body ${r.text}`);
});

// ---------- summary ----------
const tally = (s) => results.filter((r) => r.status === s).length;
console.log(`\n${tally('PASS')} passed, ${tally('FAIL')} failed, ${tally('SKIP')} skipped`);
if (ldaAllCount) console.log(`All 2026 lobbying filings: ${ldaAllCount}`);
console.log('Copy these results into docs/SCENARIO-RESULTS.md, then do Part B and Part C by hand.');
process.exit(tally('FAIL') > 0 ? 1 : 0);
