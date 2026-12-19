// Builds tests/fixtures/replies/record-cache.json: the FULL lda.gov filings for the 15 filing uuids the Phase 0
// model tests cached (mdl-record-cache.json lists them). Full filings carry client, registrant and lobbyist ids.
// Offline. Reads the main checkout's Phase 0 output read-only.
//   npx tsx scripts/fixtures/extract-record-cache.ts [phase0-out-dir]
import { readFileSync, writeFileSync } from "node:fs";

const OUT_DIR = process.argv[2] ?? "/Users/tarikmoody/Projects/second-source/scripts/phase0/out";
const TARGET = "tests/fixtures/replies/record-cache.json";

type Filing = { filing_uuid: string };
const read = <T>(f: string): T => JSON.parse(readFileSync(`${OUT_DIR}/${f}`, "utf8")) as T;

const wanted = read<Filing[]>("mdl-record-cache.json").map((f) => f.filing_uuid);
const all = new Map(read<Filing[]>("ai-filings-2026-ordered.json").map((f) => [f.filing_uuid, f]));
const missing = wanted.filter((u) => !all.has(u));
if (missing.length > 0) throw new Error(`Not in ai-filings-2026-ordered.json: ${missing.join(", ")}`);
writeFileSync(TARGET, `${JSON.stringify(wanted.map((u) => all.get(u)), null, 2)}\n`);
console.log(`wrote ${wanted.length} filings to ${TARGET}`);
