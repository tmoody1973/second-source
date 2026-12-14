// Throwaway Phase 0 (mdl), check A11 / decision 004: OpenUI Autofix on one deliberately broken generation.
// Run: node --env-file=../../../.env.local autofix.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { generateSystemPrompt } from '@openuidev/lang-core';
import { spec, parser, isValid, cache, cacheIds } from './library.mjs';
import { redact } from '../lib.mjs';

const OUT = new URL('../out/', import.meta.url).pathname;
const KEY = process.env.THESYS_API_KEY ?? process.env.OPENUI_CLOUD_API_KEY; // ponytail: in-process mapping only; .env.local untouched
const keyVar = process.env.THESYS_API_KEY ? 'THESYS_API_KEY' : 'OPENUI_CLOUD_API_KEY';

const valid = readFileSync(OUT + 'mdl-replies/anthropic_claude-sonnet-5.5_r1_1-reporter.txt', 'utf8');
// Break it two ways: a MapLink's solid flag as a string (type-mismatch), and the last line cut mid-statement.
const firstSolid = valid.match(/MapLink\(([^)]*), true,/);
const broken = valid.replace(firstSolid[0], firstSolid[0].replace(', true,', ', "yes",')).trimEnd().slice(0, -25);
const judge = (t) => { const r = parser().parse(t); return { valid: isValid(r), errors: r.meta.errors.map((e) => e.code ?? e.message), incomplete: r.meta.incomplete, unresolved: r.meta.unresolved, orphaned: r.meta.orphaned }; };
if (!isValid(parser().parse(valid)) || isValid(parser().parse(broken))) throw new Error('setup: expected valid input and broken copy');

const libraryTurn = { role: 'system', content: generateSystemPrompt({ cloud: true, library: spec }) };
const question = { role: 'user', content: 'Person: reporter\nRequest: Who started lobbying on AI bills this year?' };
const fullTurn = { role: 'user', content: `Person: reporter\nRecords: ${JSON.stringify(cache)}\n\nRequest: Who started lobbying on AI bills this year?` };

async function autofix(label, context, generation) {
  const t0 = performance.now();
  const res = await fetch('https://api.thesys.dev/v1/autofix', {
    method: 'POST', headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'openui/autofix', messages: [libraryTurn, ...context, { role: 'assistant', content: generation }] }),
  });
  const seconds = +((performance.now() - t0) / 1000).toFixed(2);
  const body = await res.text();
  let json = null; try { json = JSON.parse(body); } catch {}
  const content = json?.choices?.[0]?.message?.content ?? null;
  const out = { label, status: res.status, seconds, contextChars: context.reduce((a, m) => a + m.content.length, 0), fixStatus: json?.fix_summary?.status ?? null,
    fixedErrors: json?.fix_summary?.fixed_errors, unfixedErrors: json?.fix_summary?.unfixed_errors, usage: json?.usage, error: res.ok ? undefined : redact(body.slice(0, 600)),
    returnedParses: content ? judge(content) : null, returnedUnknownIds: content ? [...new Set(content.match(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g) ?? [])].filter((id) => !cacheIds.has(id)) : null,
    returnedEqualsInput: content === generation, returnedEqualsOriginalValid: content === valid };
  if (content) writeFileSync(`${OUT}mdl-replies/autofix_${label}.txt`, content);
  return out;
}

writeFileSync(OUT + 'mdl-replies/autofix_input-broken.txt', broken);
const results = {
  keyVariableUsed: keyVar, brokenLocal: judge(broken), validLocal: judge(valid),
  calls: [
    await autofix('broken-full-context', [fullTurn], broken),
    await autofix('broken-question-only', [question], broken),
    await autofix('valid-question-only', [question], valid),
  ],
};
writeFileSync(OUT + 'mdl-autofix.json', redact(JSON.stringify(results, null, 2)));
console.log(redact(JSON.stringify(results, null, 2)));
