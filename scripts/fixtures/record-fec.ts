// Records OpenFEC responses as test fixtures. Read-only; the key value is stripped from anything written. Run:
//   node --env-file=.env.local scripts/fixtures/record-fec.ts committee <id>...
//   node --env-file=.env.local scripts/fixtures/record-fec.ts schedule-a <out.json> key=value ...
import { writeFileSync } from "node:fs";

const key = process.env.FEC_API_KEY;
if (!key) throw new Error("FEC_API_KEY is not set");

const strip = (text: string) => text.split(key).join("REDACTED");
async function get(url: URL): Promise<string> {
  url.searchParams.set("api_key", key as string);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`OpenFEC answered ${res.status} for ${url.pathname}`);
  return strip(JSON.stringify(await res.json(), null, 2));
}

const [mode, ...args] = process.argv.slice(2);
if (mode === "committee") {
  for (const id of args) {
    writeFileSync(`tests/fixtures/fec/committee-${id}.json`, await get(new URL(`https://api.open.fec.gov/v1/committee/${id}/`)));
    console.log("wrote", id);
  }
} else if (mode === "schedule-a") {
  const [out, ...pairs] = args;
  const url = new URL("https://api.open.fec.gov/v1/schedules/schedule_a/");
  for (const p of pairs) url.searchParams.append(p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1));
  writeFileSync(out, await get(url));
  console.log("wrote", out);
} else {
  throw new Error("usage: committee <id>... | schedule-a <out.json> key=value...");
}
