// Embeds every loaded bill (bills and bill_titles, scripts/bills/load-bulk.mjs) into bill_embeddings (migration 0013), so a topic
// typed in plain words finds a bill whose titles say it differently (lib/bills/search.ts). One vector per bill, from its own
// titles, number and Congress (scripts/bills/bill-text.mjs). Decision 052.
//
// Model: openai/text-embedding-3-small through Vercel AI Gateway's OpenAI-compatible POST /v1/embeddings, with `dimensions: 512`
// (the gateway maps it to the provider's field; docs checked via Context7 /websites/vercel_ai-gateway on 2026-12-18). The
// response's providerMetadata.gateway.cost is the call's real cost; when it is missing, the cost is estimated from
// usage.prompt_tokens at $0.02 per million tokens.
//
// Spend: the estimate (characters / 3, a generous token count, at $0.02 per million) is printed before anything is sent. A
// ledger outside the repo keeps the total across runs; a batch that could take it past --cap (default $0.60) is not sent.
// Resumable: a bill whose stored hash matches its current text and model is skipped, so a re-run embeds only what is new or
// changed, and a stopped run continues where it stopped.
//
// Run (DEV database only; the host prefix must be named):
//   node scripts/bills/embed-bills.mjs --expect-host ep-noisy-bar-awak3h5y [--dry-run] [--cap 0.60] [--limit N]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Pool } from "@neondatabase/serverless";
import { billText, textHash } from "./bill-text.mjs";

const MODEL = "openai/text-embedding-3-small";
const DIMENSIONS = 512;
const MODEL_TAG = `${MODEL}@${DIMENSIONS}`;
const USD_PER_TOKEN = 0.02 / 1_000_000;
const CHARS_PER_TOKEN = 3; // generous: English runs nearer 4, so the estimate errs high
const BATCH = 512;
const URL_EMBED = "https://ai-gateway.vercel.sh/v1/embeddings";

const { values: args } = parseArgs({
  options: {
    "expect-host": { type: "string" },
    "dry-run": { type: "boolean", default: false },
    cap: { type: "string", default: "0.60" },
    limit: { type: "string" },
  },
});

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
if (!args["expect-host"] || !new URL(url).hostname.startsWith(args["expect-host"])) {
  console.error(`Refusing: --expect-host ${args["expect-host"] ? "does not match DATABASE_URL's host" : "is required"}.`); // never the host itself
  process.exit(2);
}
const key = process.env.AI_GATEWAY_API_KEY;
if (!key && !args["dry-run"]) throw new Error("AI_GATEWAY_API_KEY is not set");
const cap = Number(args.cap);
if (!Number.isFinite(cap) || cap <= 0 || cap > 0.6) throw new Error("--cap must be above 0 and at most 0.60 dollars");

const ledgerDir = join(tmpdir(), "second-source-billstatus");
const ledgerFile = join(ledgerDir, "embed-spend.json");
mkdirSync(ledgerDir, { recursive: true });
const readLedger = () => (existsSync(ledgerFile) ? JSON.parse(readFileSync(ledgerFile, "utf8")) : { usd: 0, tokens: 0, calls: 0 });
const writeLedger = (l) => writeFileSync(ledgerFile, JSON.stringify(l));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dollars = (v) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** One request for a batch of texts, retried on a busy or failing gateway. Refusals (401, 402, 403) stop the run. */
async function embed(texts) {
  for (let attempt = 1; ; attempt += 1) {
    const res = await fetch(URL_EMBED, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODEL, input: texts, dimensions: DIMENSIONS }),
      signal: AbortSignal.timeout(60_000),
    }).catch(() => null);
    if (res?.ok) {
      const json = await res.json();
      const data = [...json.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
      if (data.length !== texts.length || data.some((v) => v.length !== DIMENSIONS)) throw new Error("AI Gateway sent the wrong number or size of vectors");
      const tokens = json.usage?.prompt_tokens ?? 0;
      const reported = dollars(json.providerMetadata?.gateway?.cost);
      return { vectors: data, tokens, usd: reported ?? tokens * USD_PER_TOKEN, reported: reported !== null };
    }
    const status = res?.status ?? 0;
    await res?.body?.cancel();
    if (status === 401 || status === 402 || status === 403) throw new Error(`AI Gateway refused the call (${status}): no credit, or the key was refused`);
    if (attempt >= 4) throw new Error(`AI Gateway failed ${attempt} times (last status ${status || "no response"})`);
    await sleep(2000 * attempt);
  }
}

const pool = new Pool({ connectionString: url });
const t0 = performance.now();
try {
  const { rows } = await pool.query(
    `SELECT b.congress, b.type, b.number, e.text_hash,
            json_agg(json_build_object('title', t.title, 'titleType', t.title_type, 'isPopular', t.is_popular) ORDER BY t.id) AS titles
       FROM bills b JOIN bill_titles t USING (congress, type, number)
       LEFT JOIN bill_embeddings e USING (congress, type, number)
      GROUP BY b.congress, b.type, b.number, e.text_hash
      ORDER BY b.congress, b.type, b.number`,
  );
  const todo = rows
    .map((r) => {
      const text = billText(r, r.titles);
      return { congress: r.congress, type: r.type, number: r.number, text, hash: textHash(text, MODEL_TAG), stored: r.text_hash };
    })
    .filter((b) => b.hash !== b.stored)
    .slice(0, args.limit ? Number(args.limit) : undefined);
  const chars = todo.reduce((n, b) => n + b.text.length, 0);
  const estimate = (chars / CHARS_PER_TOKEN) * USD_PER_TOKEN;
  const ledger = readLedger();
  console.log(`${rows.length} bills loaded; ${todo.length} to embed (${chars} characters). Estimate: $${estimate.toFixed(4)}. Spent so far: $${ledger.usd.toFixed(6)} of the $${cap.toFixed(2)} cap.`);
  if (args["dry-run"] || todo.length === 0) process.exit(0);
  if (ledger.usd + estimate > cap) {
    console.error(`Refusing: the estimate would take the total past the $${cap.toFixed(2)} cap.`);
    process.exit(3);
  }
  let done = 0;
  let reportedCalls = 0;
  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH);
    const batchEstimate = (batch.reduce((n, b) => n + b.text.length, 0) / CHARS_PER_TOKEN) * USD_PER_TOKEN;
    const l = readLedger();
    if (l.usd + batchEstimate > cap) {
      console.error(`Stopping: the next batch could take the total past the $${cap.toFixed(2)} cap ($${l.usd.toFixed(6)} spent).`);
      break;
    }
    const r = await embed(batch.map((b) => b.text));
    writeLedger({ usd: l.usd + r.usd, tokens: l.tokens + r.tokens, calls: l.calls + 1 });
    if (r.reported) reportedCalls += 1;
    const values = batch.map((b, j) => ({ congress: b.congress, type: b.type, number: b.number, embedding: `[${r.vectors[j].join(",")}]`, text_hash: b.hash }));
    await pool.query(
      `INSERT INTO bill_embeddings (congress, type, number, embedding, text_hash, model)
       SELECT congress, type, number, embedding::halfvec(${DIMENSIONS}), text_hash, $2 FROM jsonb_to_recordset($1::jsonb)
         AS x(congress int, type text, number int, embedding text, text_hash text)
       ON CONFLICT (congress, type, number) DO UPDATE SET embedding = excluded.embedding, text_hash = excluded.text_hash,
         model = excluded.model, embedded_at = now()`,
      [JSON.stringify(values), MODEL_TAG],
    );
    done += batch.length;
    console.log(`${done}/${todo.length} embedded; ${r.tokens} tokens, $${r.usd.toFixed(6)}${r.reported ? " (reported)" : " (estimated)"}`);
  }
  const final = readLedger();
  const { rows: count } = await pool.query("SELECT count(*)::int AS n, pg_size_pretty(pg_total_relation_size('bill_embeddings')) AS size FROM bill_embeddings");
  console.log(JSON.stringify({ embedded: done, inTable: count[0].n, tableSize: count[0].size, spentTotalUsd: Number(final.usd.toFixed(6)), tokensTotal: final.tokens, costReportedOn: `${reportedCalls} calls`, seconds: Math.round((performance.now() - t0) / 1000) }));
} finally {
  await pool.end();
}
