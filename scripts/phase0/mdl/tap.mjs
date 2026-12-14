// Throwaway Phase 0 (mdl): what makes a tap fast? Tap-only variants at reasoning_effort low.
// Reuses each model's saved low-effort reply 1 (runs 1-3) as the map being tapped.
// Run: EFFORT=low node --env-file=../../../.env.local tap.mjs [model ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { mergeStatements } from '@openuidev/lang-core';
import { cache, cacheIds, promptFor, parser, isValid } from './library.mjs';
import { call, pickDeeperNode, ask } from './run.mjs';
import { redact } from '../lib.mjs';

const OUT = new URL('../out/', import.meta.url).pathname;
const DIR = OUT + 'mdl-replies/';
const MODELS = process.argv.slice(2).length ? process.argv.slice(2) : ['anthropic/claude-sonnet-5.5', 'google/gemini-3.8-flash', 'openai/gpt-6-luna-fast'];
const sysEdit = promptFor(true);
const CAP = ' Add at most 6 new nodes.';
const NODES_ONLY = ' Output only the new MapNode and MapLink statements and the updated MapCanvas statement, at most 6 new nodes. Do not write or change any panel statement.';
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

// Records that mention the tapped node, standing in for "the tool fetched this node's records".
const trimmedAsk = (label) => {
  const key = label.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter((w) => w.length > 3).slice(0, 2);
  const keep = cache.filter((r) => key.every((w) => JSON.stringify(r).toLowerCase().includes(w)));
  return { text: `Person: reporter\nRecords (the record cache for this investigation, JSON; filing_uuid is each record's ID):\n${JSON.stringify(keep)}\n\nRequest: Who started lobbying on AI bills this year?`, kept: keep.length };
};
// Anthropic explicit caching marker; other providers cache implicitly and ignore it.
const cached = (m) => ({ ...m, content: [{ type: 'text', text: m.content, cache_control: { type: 'ephemeral' } }] });

const VARIANTS = {
  baseline: {},
  cache: { cache: true },
  trim: { trim: true },
  cap: { cap: true },
  fastest: { sort: true },
  all: { cache: true, trim: true, cap: true, sort: true },
  nodesOnly: { nodesOnly: true },
};
const ONLY = process.env.VARIANTS?.split(',');

const rows = [];
for (const model of MODELS) {
  const slug = model.replace('/', '_') + '_effort-low';
  const maps = [1, 2, 3].map((run) => readFileSync(`${DIR}${slug}_r${run}_1-reporter.txt`, 'utf8'));
  for (const [name, v] of Object.entries(VARIANTS).filter(([n]) => !ONLY || ONLY.includes(n))) {
    for (const [i, prev] of maps.entries()) {
      const node = pickDeeperNode(prev);
      if (!node) { rows.push({ model, variant: name, run: i + 1, error: 'no node to tap' }); continue; }
      const t = v.trim ? trimmedAsk(node.props.label) : { text: ask('reporter', 'Who started lobbying on AI bills this year?'), kept: cache.length };
      const tap = `Person: reporter\nAction: go deeper. The person tapped node "${node.props.id}" (${node.props.label}). Expand from this node: add the new nodes and links the records support. Output only new or changed statements.${v.cap ? CAP : ''}${v.nodesOnly ? NODES_ONLY : ''}`;
      let msgs = [{ role: 'system', content: sysEdit }, { role: 'user', content: t.text }, { role: 'assistant', content: prev }, { role: 'user', content: tap }];
      if (v.cache) msgs = [cached(msgs[0]), cached(msgs[1]), msgs[2], msgs[3]];
      const r = await call(model, msgs, v.sort ? { providerOptions: { gateway: { sort: 'tps' } } } : {});
      if (r.error) { rows.push({ model, variant: name, run: i + 1, error: r.error }); console.log(model, name, i + 1, r.error); continue; }
      const merged = mergeStatements(prev, r.text);
      const pm = parser().parse(merged), pp = parser().parse(r.text);
      writeFileSync(`${DIR}${slug}_tap-${name}_r${i + 1}.txt`, redact(r.text));
      const u = r.usage ?? {};
      const row = {
        model, variant: name, run: i + 1, recordsSent: t.kept, mergedValid: isValid(pm), mergedMeta: { unresolved: pm.meta.unresolved, orphaned: pm.meta.orphaned, errors: pm.meta.errors },
        patchStatements: pp.meta.statementCount, unknownRecordIds: [...new Set(r.text.match(UUID) ?? [])].filter((id) => !cacheIds.has(id)),
        firstMapNodeS: r.firstMapNodeS, firstTokenS: r.firstTokenS, totalS: r.totalS,
        promptTokens: u.prompt_tokens, cachedTokens: u.prompt_tokens_details?.cached_tokens ?? u.cache_read_input_tokens ?? 0, completionTokens: u.completion_tokens,
        reasoningTokens: u.completion_tokens_details?.reasoning_tokens ?? 0, cost: u.cost,
      };
      rows.push(row);
      console.log(model.padEnd(28), name.padEnd(8), row.run, `node1=${row.firstMapNodeS}s total=${row.totalS}s valid=${row.mergedValid} in=${row.promptTokens} cached=${row.cachedTokens} out=${row.completionTokens} $${row.cost?.toFixed(4)}`);
    }
  }
}
writeFileSync(OUT + (ONLY ? `mdl-tap-speed-${ONLY.join('-')}.json` : 'mdl-tap-speed.json'), redact(JSON.stringify(rows, null, 2)));
