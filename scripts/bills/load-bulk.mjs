// Loads every bill of the 117th, 118th and 119th Congresses, with every title each has carried, into the bills and bill_titles
// tables (migration 0012), from GovInfo's free BILLSTATUS bulk data. Named-act search (lib/bills/search.ts) reads them.
//
// Source and legal notes:
// - Data: GovInfo Bulk Data, Bill Status XML (https://www.govinfo.gov/bulkdata/BILLSTATUS), produced by the Library of
//   Congress (Congress.gov) and published by GPO. The Bill Status User Guide (github.com/usgpo/bill-status), section "Data Set":
//   "In general, there are no restrictions on re-use of information in the Bill Status data set because U.S. Government works
//   are not subject to copyright protection and are in the public domain. GPO and its legislative branch data partners do not
//   restrict downstream uses of Bill Status data, except that independent providers should be aware that only GPO and its
//   legislative branch data partners are entitled to represent that they are the providers of official Bill Status data."
//   Each file's own dc:rights: "Pursuant to Title 17 Section 105 of the United States Code, this file is not subject to
//   copyright protection and is in the public domain." So this app never calls these rows the official record: each bill
//   links to its Congress.gov page, which is.
// - Attribution (api.congress.gov README, not required): "Data retrieved from Congress.gov (https://www.congress.gov/)".
// - Politeness: no key is needed and GovInfo states no rate limit for bulk files. This script downloads one zip at a time,
//   with a pause between, sends a plain User-Agent, and keeps the zips in a temp folder outside the repo so a re-run does not
//   download them again (pass --fresh to download again).
//
// Run (DEV database only; the host prefix must be named, so a production URL cannot be used by accident):
//   node scripts/bills/load-bulk.mjs --expect-host ep-noisy-bar-awak3h5y [--congress 117,118,119] [--fresh]
// Idempotent: bills are upserted on (congress, type, number) and each bill's titles are replaced in the same transaction.
import { spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, statSync } from "node:fs";
import { rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";
import { Pool } from "@neondatabase/serverless";
import { documentSplitter, parseBillStatus } from "./parse-billstatus.mjs";

const TYPES = ["hr", "s", "hjres", "sjres", "hres", "sres", "hconres", "sconres"];
const BATCH = 500;
const PAUSE_MS = 2000;
const UA = "second-source-bills-loader/1.0 (bulk BILLSTATUS reader)";
const zipUrl = (c, t) => `https://www.govinfo.gov/bulkdata/BILLSTATUS/${c}/${t}/BILLSTATUS-${c}-${t}.zip`;

const { values: args } = parseArgs({
  options: {
    "expect-host": { type: "string" },
    congress: { type: "string", default: "117,118,119" },
    fresh: { type: "boolean", default: false },
  },
});

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const host = new URL(url).hostname;
if (!args["expect-host"] || !host.startsWith(args["expect-host"])) {
  // The host is never printed: only whether it matched.
  console.error(`Refusing to load: --expect-host ${args["expect-host"] ? "does not match DATABASE_URL's host" : "is required"}.`);
  process.exit(2);
}
const congresses = args.congress.split(",").map(Number).filter((n) => n >= 93 && n <= 130);
const cacheDir = join(tmpdir(), "second-source-billstatus");
mkdirSync(cacheDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The zip, from the cache folder unless --fresh or missing. Returns its path and whether it was downloaded now. */
async function fetchZip(c, t) {
  const file = join(cacheDir, `BILLSTATUS-${c}-${t}.zip`);
  if (!args.fresh && existsSync(file) && statSync(file).size > 0) return { file, downloaded: false };
  const res = await fetch(zipUrl(c, t), { headers: { "user-agent": UA } });
  if (!res.ok || !res.body) throw new Error(`GovInfo answered ${res.status} for ${c} ${t}`);
  const part = `${file}.part`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(part));
  await rename(part, file);
  return { file, downloaded: true };
}

const BILL_COLS = "congress int, type text, number int, title text, policy_area text, subjects jsonb, latest_action_date date, latest_action_text text, law_number text, law_type text, sponsor text, related jsonb, update_date timestamptz";

/** One transaction: upsert the bills, replace their titles. */
async function flush(pool, batch) {
  if (batch.length === 0) return;
  const bills = batch.map(({ bill: b }) => ({
    congress: b.congress, type: b.type, number: b.number, title: b.title, policy_area: b.policyArea, subjects: b.subjects,
    latest_action_date: b.latestActionDate, latest_action_text: b.latestActionText, law_number: b.lawNumber, law_type: b.lawType,
    sponsor: b.sponsor, related: b.related, update_date: b.updateDate,
  }));
  const titles = batch.flatMap(({ bill: b, titles: ts }) => ts.map((t) => ({ congress: b.congress, type: b.type, number: b.number, title: t.title, title_type: t.titleType, is_popular: t.isPopular })));
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO bills (congress, type, number, title, policy_area, subjects, latest_action_date, latest_action_text, law_number, law_type, sponsor, related, update_date)
       SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(${BILL_COLS})
       ON CONFLICT (congress, type, number) DO UPDATE SET title = excluded.title, policy_area = excluded.policy_area, subjects = excluded.subjects,
         latest_action_date = excluded.latest_action_date, latest_action_text = excluded.latest_action_text, law_number = excluded.law_number,
         law_type = excluded.law_type, sponsor = excluded.sponsor, related = excluded.related, update_date = excluded.update_date`,
      [JSON.stringify(bills)],
    );
    await client.query(
      `DELETE FROM bill_titles t USING jsonb_to_recordset($1::jsonb) AS x(congress int, type text, number int)
       WHERE t.congress = x.congress AND t.type = x.type AND t.number = x.number`,
      [JSON.stringify(bills.map(({ congress, type, number }) => ({ congress, type, number })))],
    );
    await client.query(
      `INSERT INTO bill_titles (congress, type, number, title, title_type, is_popular)
       SELECT congress, type, number, title, title_type, is_popular FROM jsonb_to_recordset($1::jsonb)
         AS x(congress int, type text, number int, title text, title_type text, is_popular boolean)`,
      [JSON.stringify(titles)],
    );
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

/** Streams every file of one zip through `unzip -p`, parses each, and writes in batches. Returns [bills, skipped]. */
async function loadZip(pool, file) {
  const child = spawn("unzip", ["-p", file], { stdio: ["ignore", "pipe", "inherit"] });
  child.stdout.setEncoding("utf8");
  const docs = [];
  const split = documentSplitter((d) => docs.push(d));
  let batch = [];
  let bills = 0;
  let skipped = 0;
  const drain = async () => {
    for (const d of docs.splice(0)) {
      const r = parseBillStatus(d);
      if (r) batch.push(r);
      else skipped += 1;
    }
    if (batch.length >= BATCH) {
      await flush(pool, batch);
      bills += batch.length;
      batch = [];
    }
  };
  for await (const chunk of child.stdout) {
    split.push(chunk);
    await drain(); // awaiting here holds the stream, so a slow write never piles up documents
  }
  split.end();
  await drain();
  await flush(pool, batch);
  bills += batch.length;
  const code = await new Promise((r) => (child.exitCode !== null ? r(child.exitCode) : child.on("close", r)));
  if (code !== 0) throw new Error(`unzip exited ${code} for ${file}`);
  return [bills, skipped];
}

const t0 = performance.now();
const pool = new Pool({ connectionString: url });
const loaded = {};
let downloads = 0;
try {
  for (const c of congresses) {
    for (const t of TYPES) {
      const { file, downloaded } = await fetchZip(c, t);
      if (downloaded) downloads += 1;
      const [n, skipped] = await loadZip(pool, file);
      loaded[`${c} ${t}`] = n;
      console.log(`${c} ${t}: ${n} bills${skipped ? `, ${skipped} documents skipped` : ""}${downloaded ? " (downloaded)" : " (cached zip)"}`);
      if (downloaded) await sleep(PAUSE_MS);
    }
  }
  const { rows: perCongress } = await pool.query("SELECT congress, count(*)::int AS bills, count(law_number)::int AS laws FROM bills GROUP BY congress ORDER BY congress");
  const { rows: titleRows } = await pool.query("SELECT congress, count(*)::int AS titles, count(*) FILTER (WHERE is_popular)::int AS popular FROM bill_titles GROUP BY congress ORDER BY congress");
  console.log(JSON.stringify({ perCongress, titleRows, downloads, seconds: Math.round((performance.now() - t0) / 1000) }));
} finally {
  await pool.end();
}
