// Converts the copied Phase 0 replies in tests/fixtures/replies into Phase 1 syntax (decision 019).
// Offline and idempotent. Needs tests/fixtures/replies/record-cache.json (see extract-record-cache.ts).
//   npx tsx scripts/fixtures/convert-phase0-replies.ts
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { LdaFiling } from "../../lib/sources/lda";
import { CONVERSIONS, convertAll, syntheticTap8 } from "./convert-lib";

const DIR = "tests/fixtures/replies";
const cache = JSON.parse(readFileSync(`${DIR}/record-cache.json`, "utf8")) as LdaFiling[];
const converted = convertAll(cache, (name) => readFileSync(`${DIR}/${name}`, "utf8"));

for (const { name } of CONVERSIONS) {
  const out = converted.get(name);
  if (!out) throw new Error(`missing ${name}`);
  const base = `${DIR}/${name.replace(/\.txt$/, "")}`;
  writeFileSync(`${base}.phase1.txt`, out.text);
  if (out.dropped.length > 0) writeFileSync(`${base}.phase1.dropped.json`, `${JSON.stringify(out.dropped, null, 2)}\n`);
  else if (existsSync(`${base}.phase1.dropped.json`)) rmSync(`${base}.phase1.dropped.json`);
  console.log(`${name}: ${out.ids.size} typed ids, ${out.dropped.length} dropped`);
}
const tap = converted.get("anthropic_claude-sonnet-5.5_effort-low_tap-nodesOnly_r1.txt");
writeFileSync(`${DIR}/synthetic-tap-8-new-nodes.phase1.txt`, syntheticTap8(tap?.text ?? ""));
