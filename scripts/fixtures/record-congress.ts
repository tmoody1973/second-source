// Records Congress.gov v3 bill responses as test fixtures: detail, actions, cosponsors and
// committees, one file per bill. Read-only; the key value is stripped. Run:
//   node --env-file=.env.local scripts/fixtures/record-congress.ts 119 s 4591 119 hr 2794 ...
import { writeFileSync } from "node:fs";

const key = process.env.CONGRESS_API_KEY;
if (!key) throw new Error("CONGRESS_API_KEY is not set");

async function get(path: string): Promise<unknown> {
  const url = new URL(`https://api.congress.gov/v3/${path}`);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "250");
  url.searchParams.set("api_key", key as string);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Congress.gov answered ${res.status} for /${path}`);
  return res.json();
}

const args = process.argv.slice(2);
for (let i = 0; i + 2 < args.length + 0; i += 3) {
  const [congress, type, number] = args.slice(i, i + 3);
  const base = `bill/${congress}/${type}/${number}`;
  const record = {
    bill: await get(base),
    actions: await get(`${base}/actions`),
    cosponsors: await get(`${base}/cosponsors`),
    committees: await get(`${base}/committees`),
  };
  const text = JSON.stringify(record, null, 2).split(key).join("REDACTED");
  writeFileSync(`tests/fixtures/congress/${type}${number}-${congress}.json`, text);
  console.log("wrote", type, number);
}
