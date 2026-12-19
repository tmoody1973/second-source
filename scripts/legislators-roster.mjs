// Writes lib/member/roster.json: what the member card needs from github.com/unitedstates/congress-legislators (CC0 1.0,
// public domain), joined on bioguide id only. Run: node scripts/legislators-roster.mjs [dir-with-the-four-json-files]
// Without a dir it downloads them from https://unitedstates.github.io/congress-legislators/. Formats as of 2026-12-17:
// legislators-current (id.bioguide, terms[].type/url), legislators-social-media (id.bioguide, social.twitter|facebook|
// youtube|youtube_id|instagram|bluesky|mastodon), committees-current (thomas_id, name, subcommittees[].thomas_id/name),
// committee-membership-current ({ code: [{ bioguide, title? }] }, a subcommittee's code = parent thomas_id + its thomas_id).
import { readFile, writeFile } from "node:fs/promises";

const BASE = "https://unitedstates.github.io/congress-legislators/";
const FILES = ["legislators-current", "legislators-social-media", "committees-current", "committee-membership-current"];
const SERVICES = ["twitter", "bluesky", "facebook", "instagram", "youtube", "youtube_id", "mastodon"];
const dir = process.argv[2];

async function get(name) {
  if (dir) return JSON.parse(await readFile(`${dir}/${name}.json`, "utf8"));
  const res = await fetch(`${BASE}${name}.json`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return res.json();
}

const [legislators, social, committees, membership] = await Promise.all(FILES.map(get));
const BIOGUIDE = /^[A-Z]\d{6}$/;

const names = {};
for (const c of committees) {
  names[c.thomas_id] = c.name;
  for (const s of c.subcommittees ?? []) names[`${c.thomas_id}${s.thomas_id}`] = s.name;
}

const members = {};
for (const l of legislators) {
  const id = l.id?.bioguide;
  const t = l.terms?.at(-1);
  if (!BIOGUIDE.test(id ?? "") || !t) continue;
  members[id] = { chamber: t.type, ...(/^https?:\/\//.test(t.url ?? "") ? { website: t.url } : {}), social: {}, committees: [] };
}
for (const s of social) {
  const m = members[s.id?.bioguide];
  if (!m) continue;
  for (const k of SERVICES) if (typeof s.social?.[k] === "string" && s.social[k].trim()) m.social[k] = s.social[k].trim();
}
for (const [code, list] of Object.entries(membership)) {
  if (!names[code]) continue;
  for (const x of list) {
    const m = members[x.bioguide];
    if (m) m.committees.push(x.title ? [code, x.title] : [code]);
  }
}

const out = { source: "https://github.com/unitedstates/congress-legislators", licence: "CC0 1.0", asOf: new Date().toISOString().slice(0, 10), committees: names, members };
await writeFile(new URL("../lib/member/roster.json", import.meta.url), `${JSON.stringify(out)}\n`);
console.log(`roster: ${Object.keys(members).length} members, ${Object.keys(names).length} committees, as of ${out.asOf}`);
