// Throwaway Phase 0 (mdl), decision 003: five requests x three models through Vercel AI Gateway.
// Run: node --env-file=../../../.env.local run.mjs [runNumber]
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { mergeStatements } from '@openuidev/lang-core';
import { cache, cacheIds, promptFor, parser, isValid } from './library.mjs';
import { redact } from '../lib.mjs';

const OUT = new URL('../out/', import.meta.url).pathname;
const DIR = OUT + 'mdl-replies/';
mkdirSync(DIR, { recursive: true });
const RUN = Number(process.argv[2] ?? 1);
const EFFORT = process.env.EFFORT; // optional reasoning_effort, e.g. low; results go to separate files
const TAG = process.env.TAG; // optional: added to result file and reply names so a re-run on other models overwrites nothing
const MODELS = process.env.MODELS?.split(',').map((m) => m.trim()).filter(Boolean) ?? ['anthropic/claude-sonnet-5.5', 'openai/gpt-6-luna-fast', 'google/gemini-3.8-flash']; // MODELS=a,b,c overrides
const prices = Object.fromEntries(JSON.parse(readFileSync(OUT + 'mdl-gateway-models.json', 'utf8')).data.filter((m) => MODELS.includes(m.id)).map((m) => [m.id, m.pricing]));

export const records = `Records (the record cache for this investigation, JSON; filing_uuid is each record's ID):\n${JSON.stringify(cache)}`;
export const ask = (person, q) => `Person: ${person}\n${records}\n\nRequest: ${q}`;
const WATCH_CLIENT = 'FIVETRAN, INC.'; // a client in the cache (DLA Piper registration)
const NONE_COMPANY = 'Hasbro, Inc.'; // 0 filings by this name among the 2,731 saved AI filings
const Q1 = 'Who started lobbying on AI bills this year?';

// Walk a parse tree and collect every element node.
export function elements(node, acc = []) {
  if (Array.isArray(node)) node.forEach((n) => elements(n, acc));
  else if (node && typeof node === 'object') {
    if (node.typeName) acc.push(node);
    Object.values(node.props ?? node).forEach((v) => elements(v, acc));
  }
  return acc;
}
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function inspect(text, parsedFor) {
  const els = elements(parsedFor.root);
  const of = (t) => els.filter((e) => e.typeName === t);
  const named = [
    ...of('MapNode').map((e) => e.props.recordId), ...of('MapLink').map((e) => e.props.recordId),
    ...of('FilingCard').map((e) => e.props.recordId), ...of('LeadCard').flatMap((e) => e.props.evidenceRefs ?? []),
  ].filter((x) => typeof x === 'string' && x);
  const unknown = [...new Set([...named, ...(text.match(UUID) ?? [])])].filter((id) => !cacheIds.has(id));
  const links = of('MapLink');
  return {
    nodes: of('MapNode').length, links: links.length, solidLinks: links.filter((l) => l.props.solid === true).length,
    unknownRecordIds: unknown, noRecords: of('NoRecords').length, watchForms: of('WatchForm').map((e) => e.props),
    leads: of('LeadCard').length, checkSteps: of('CheckSteps').length, components: [...new Set(els.map((e) => e.typeName))],
  };
}

export async function call(model, messages, extra = {}) {
  const t0 = performance.now();
  const res = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(240_000),
    headers: { Authorization: `Bearer ${process.env.AI_GATEWAY_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, stream: true, stream_options: { include_usage: true }, max_tokens: 8000, ...(EFFORT && { reasoning_effort: EFFORT }), ...extra }),
  });
  if (!res.ok) return { error: `${res.status} ${redact((await res.text()).slice(0, 500))}`, totalS: (performance.now() - t0) / 1000 };
  let text = '', buf = '', usage = null, firstAnyDelta = null, firstToken = null, firstStatement = null, firstMapNode = null, finish = null, genId = null;
  const dec = new TextDecoder();
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:') || line === 'data: [DONE]') continue;
      let j; try { j = JSON.parse(line.slice(5)); } catch { continue; }
      genId ??= j.id;
      if (j.usage) usage = j.usage;
      const ch = j.choices?.[0];
      if (ch?.finish_reason) finish = ch.finish_reason;
      const d = ch?.delta ?? {};
      if (firstAnyDelta === null && (d.content || d.reasoning || d.reasoning_content)) firstAnyDelta = performance.now() - t0;
      if (!d.content) continue;
      text += d.content;
      if (firstToken === null) firstToken = performance.now() - t0;
      if (firstMapNode === null && /^\s*\w+\s*=\s*MapNode\(.*\)\s*$/m.test(text.slice(0, text.lastIndexOf('\n') + 1))) firstMapNode = performance.now() - t0;
      if (firstStatement === null) {
        const upTo = text.slice(0, text.lastIndexOf('\n') + 1);
        if (upTo) { const r = parser().parse(upTo); if (r.meta.statementCount >= 1 && !r.meta.incomplete) firstStatement = performance.now() - t0; }
      }
    }
  }
  const s = (ms) => (ms === null ? null : +(ms / 1000).toFixed(2));
  const p = prices[model];
  const cost = usage ? usage.prompt_tokens * Number(p.input) + usage.completion_tokens * Number(p.output) : null;
  return { text, usage, finish, genId, firstAnyDeltaS: s(firstAnyDelta), firstTokenS: s(firstToken), firstStatementS: s(firstStatement), firstMapNodeS: s(firstMapNode), totalS: s(performance.now() - t0), costUsdFromListPrice: cost };
}

export function pickDeeperNode(program) {
  const nodes = elements(parser().parse(program).root).filter((e) => e.typeName === 'MapNode');
  return nodes.find((n) => /INVARIANT/i.test(n.props.label)) ?? nodes.find((n) => n.props.kind === 'lobbying_firm') ?? nodes.find((n) => n.props.kind === 'organization') ?? null;
}

async function runModel(model) {
  const slug = model.replace('/', '_') + (EFFORT ? `_effort-${EFFORT}` : '') + (TAG ? `_${TAG}` : '');
  const sys = promptFor(false), sysEdit = promptFor(true);
  const out = [];
  const save = (req, r, extra = {}) => {
    if (r.text !== undefined) writeFileSync(`${DIR}${slug}_r${RUN}_${req}.txt`, redact(r.text));
    const { text, ...rest } = r;
    out.push({ model, run: RUN, req, ...rest, ...extra });
  };
  const judge = (text) => { const pr = parser().parse(text); return { valid: isValid(pr), meta: { incomplete: pr.meta.incomplete, errors: pr.meta.errors, unresolved: pr.meta.unresolved, orphaned: pr.meta.orphaned, statementCount: pr.meta.statementCount }, ...inspect(text, pr) }; };

  const u1 = ask('reporter', Q1);
  const r1 = await call(model, [{ role: 'system', content: sys }, { role: 'user', content: u1 }]);
  save('1-reporter', r1, r1.text !== undefined ? judge(r1.text) : {});

  const r2 = await call(model, [{ role: 'system', content: sys }, { role: 'user', content: ask('student', Q1) }]);
  save('2-student', r2, r2.text !== undefined ? judge(r2.text) : {});

  const node = r1.text ? pickDeeperNode(r1.text) : null;
  if (node) {
    const tap = `Person: reporter\nAction: go deeper. The person tapped node "${node.props.id}" (${node.props.label}). Expand from this node: add the new nodes and links the records support. Output only new or changed statements.`;
    const r3 = await call(model, [{ role: 'system', content: sysEdit }, { role: 'user', content: u1 }, { role: 'assistant', content: r1.text }, { role: 'user', content: tap }]);
    if (r3.text !== undefined) {
      const merged = mergeStatements(r1.text, r3.text);
      writeFileSync(`${DIR}${slug}_r${RUN}_3-deeper-merged.txt`, merged);
      const patch = parser().parse(r3.text);
      save('3-deeper', r3, { tappedNode: node.props, patchStatements: patch.meta.statementCount, patchValidAlone: isValid(patch), mergedValid: isValid(parser().parse(merged)), ...judge(merged), patchUnknownRecordIds: [...new Set(r3.text.match(UUID) ?? [])].filter((id) => !cacheIds.has(id)) });
    } else save('3-deeper', r3, { tappedNode: node.props });
  } else out.push({ model, run: RUN, req: '3-deeper', error: 'NOT RUN: no MapNode found in request 1 reply to tap' });

  const r4 = await call(model, [{ role: 'system', content: sys }, { role: 'user', content: ask('reporter', `Watch for new filings by ${WATCH_CLIENT}`) }]);
  save('4-watch', r4, r4.text !== undefined ? judge(r4.text) : {});

  const r5 = await call(model, [{ role: 'system', content: sys }, { role: 'user', content: ask('reporter', `What AI lobbying has ${NONE_COMPANY} filed this year?`) }]);
  save('5-no-records', r5, r5.text !== undefined ? judge(r5.text) : {});
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
const results = (await Promise.all(MODELS.map(runModel))).flat();
const file = OUT + (EFFORT ? `mdl-results-effort-${EFFORT}${TAG ? `-${TAG}` : ''}.json` : `mdl-results${TAG ? `-${TAG}` : ''}.json`);
const prior = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).filter((r) => r.run !== RUN) : [];
writeFileSync(file, redact(JSON.stringify([...prior, ...results], null, 2)));
for (const r of results) console.log(r.model.padEnd(28), r.req.padEnd(13), r.error ?? `valid=${r.valid} ttft=${r.firstTokenS} stmt1=${r.firstStatementS} total=${r.totalS} tok=${r.usage?.prompt_tokens}/${r.usage?.completion_tokens} $${r.costUsdFromListPrice?.toFixed(4)} unknownIds=${r.unknownRecordIds?.length} links=${r.links} noRec=${r.noRecords}`);
}
