// Records lda.gov responses as test fixtures. One live read per run; the key value is
// stripped from anything written. Run:
//   node --env-file=.env.local scripts/fixtures/record-lda.ts filing <uuid>...
//   node --env-file=.env.local scripts/fixtures/record-lda.ts page <out.json> key=value ...
import { writeFileSync } from "node:fs";

const key = process.env.LDA_API_KEY;
if (!key) throw new Error("LDA_API_KEY is not set");

const strip = (text: string) => text.split(key).join("REDACTED");
async function get(url: URL): Promise<string> {
  const res = await fetch(url, { headers: { Authorization: `Token ${key}`, Accept: "application/json" } });
  if (!res.ok) throw new Error(`lda.gov answered ${res.status} for ${url.pathname}`);
  return strip(JSON.stringify(await res.json(), null, 2));
}

const [mode, ...args] = process.argv.slice(2);
if (mode === "filing") {
  for (const uuid of args) {
    writeFileSync(`tests/fixtures/lda/filings/${uuid}.json`, await get(new URL(`https://lda.gov/api/v1/filings/${uuid}/`)));
    console.log("wrote", uuid);
  }
} else if (mode === "page") {
  const [out, ...pairs] = args;
  const url = new URL("https://lda.gov/api/v1/filings/");
  for (const p of pairs) url.searchParams.set(p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1));
  url.searchParams.set("page_size", "25");
  writeFileSync(out, await get(url));
  console.log("wrote", out);
} else {
  throw new Error("usage: filing <uuid>... | page <out.json> key=value...");
}
