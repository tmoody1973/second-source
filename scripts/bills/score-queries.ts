// Scores named-act search on the research file's 20 queries against the loaded bills (DEV database). Words only: no model, no
// money. With --meaning, each query is also embedded (lib/bills/embed.ts, about $0.0000001 each; the total the gateway reports
// is printed) and the meaning list is fused in, as the app does (decision 052).
// Run: npx tsx scripts/bills/score-queries.ts --expect-host ep-noisy-bar-awak3h5y [--meaning]
// A query scores a hit when any expected bill is in its top five; query 20 scores when nothing is found.
import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { and, eq, or } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { bills } from "@/lib/db/schema";
import { embedQuery } from "@/lib/bills/embed";
import { searchBillTitles } from "@/lib/bills/search";
import { parseBillId } from "@/lib/sources/lda";

type Q = { n: number; query: string; expect: string[] };
const { values } = parseArgs({ options: { "expect-host": { type: "string" }, meaning: { type: "boolean", default: false } } });
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const host = new URL(process.env.DATABASE_URL ?? "postgres://none").hostname;
if (!values["expect-host"] || !host.startsWith(values["expect-host"])) {
  console.error("Refusing: --expect-host does not match DATABASE_URL's host.");
  process.exit(2);
}

const { queries } = JSON.parse(readFileSync("tests/fixtures/bills/act-queries.json", "utf8")) as { queries: Q[] };
const db = getDb();

// The expected bills are real records: print each one's title and law, so the fixture is checked, not trusted.
const expected = [...new Set(queries.flatMap((q) => q.expect))].map((id) => parseBillId(id)!);
const rows = await db.select({ congress: bills.congress, type: bills.type, number: bills.number, title: bills.title, law: bills.lawNumber }).from(bills)
  .where(or(...expected.map((b) => and(eq(bills.congress, b.congress), eq(bills.type, b.type), eq(bills.number, b.number)))));
console.log("## Expected bills, as loaded");
for (const b of expected) {
  const r = rows.find((x) => x.congress === b.congress && x.type === b.type && x.number === b.number);
  console.log(`- ${b.type}${b.number}-${b.congress}: ${r ? `${r.title}${r.law ? ` (Public Law ${r.law})` : ""}` : "NOT LOADED"}`);
}

let hits = 0;
let costUsd = 0;
const times: number[] = [];
const embed = async (t: string) => {
  const e = await embedQuery(t);
  costUsd += e.costUsd ?? 0;
  return e;
};
console.log("\n## Top five per query");
for (const q of queries) {
  const t0 = performance.now();
  const r = await searchBillTitles(db, q.query, values.meaning ? { embed } : {});
  const ms = Math.round(performance.now() - t0);
  times.push(ms);
  const top = r.status === "ok" ? r.bills.slice(0, 5) : [];
  const hit = q.expect.length === 0 ? r.status === "none" : top.some((b) => q.expect.includes(b.id));
  if (hit) hits += 1;
  const found = q.expect.filter((id) => top.some((b) => b.id === id));
  console.log(`\n${q.n}. "${q.query}": ${hit ? "HIT" : "MISS"} (${found.length}/${q.expect.length} expected in top 5, ${ms} ms${r.meaning ? `, meaning ${r.meaning}` : ""})`);
  if (r.status === "none") console.log(`   no bills found; words no title holds: ${r.missing.join(", ") || "none"}`);
  for (const b of top) console.log(`   ${q.expect.includes(b.id) ? "*" : " "} ${b.label} (${b.congress}th) ${b.match}${b.law ? `, ${b.law}` : ""}: ${b.title}${b.matchedTitle ? ` [matched: ${b.matchedTitle.slice(0, 90)}]` : ""}`);
}
console.log(`\nScore: ${hits}/${queries.length} (hit@5; query 20 scores on no bills found)`);
const sorted = [...times].sort((a, b) => a - b);
const pct = (p: number) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
console.log(`Time per query: median ${pct(50)} ms, p95 ${pct(95)} ms, max ${sorted.at(-1)} ms${values.meaning ? `; embedding cost AI Gateway reported: $${costUsd.toFixed(8)}` : ""}`);
process.exit(0);
