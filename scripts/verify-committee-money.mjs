// Read-only live check of lib/money/committee-money.ts (decision 053): Senate Banking (SSBK) x Anthropic, since 2025-01-01.
// Run: node --env-file=/path/to/.env.local scripts/verify-committee-money.mjs [--out /path/result.json]
// Reads OpenFEC and lda.gov only. Never prints a key. Stops (does not retry) on the first 429, and past a call budget of
// 400 FEC and 250 lda.gov requests: from then on every request answers as a 429 that asks for a longer wait than the app
// holds for, so the source functions give up and say "could not check".
import { writeFileSync } from "node:fs";
import { tsImport } from "tsx/esm/api";

const BUDGET = { fec: 400, lda: 250 };
const QUERY = {
  committeeCode: "SSBK",
  company: { clientName: "Anthropic", employerSpellings: ["ANTHROPIC"], pacCommitteeId: "C00946111" },
  since: "2025-01-01",
};
// A third-party DRAFT, not authoritative and not audited: compared with, never forced to agree.
const REFERENCE = {
  employees: { Ricketts: 234500, Rounds: 161600, Warner: 133000, McCormick: 91000, "Van Hollen": 84000, Scott: 75000, Britt: 69500, Banks: 67000, Reed: 58500, Cramer: 57000, Warnock: 40000, "Blunt Rochester": 12000, "Cortez Masto": 10000, Hagerty: 7000, Kim: 500, Gallego: 320, Alsobrooks: 20, Warren: 0, Tillis: 0, Crapo: 0, Kennedy: 0, Lummis: 0, Moreno: 0 },
  employeesSum: 1100940,
  pacTotal: 30000,
  lobbyistsTotal: 74800,
};

const out = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : null;
const calls = { fec: 0, lda: 0, other: 0 };
const stopped = { fec: null, lda: null };
const realFetch = globalThis.fetch;
const stop = () => new Response("{}", { status: 429, headers: { "Retry-After": "3600" } });
globalThis.fetch = async (input, init) => {
  const host = new URL(String(input instanceof Request ? input.url : input)).host;
  const src = host === "api.open.fec.gov" ? "fec" : host === "lda.gov" ? "lda" : "other";
  if (src !== "other" && stopped[src]) return stop();
  if (src !== "other" && calls[src] >= BUDGET[src]) {
    stopped[src] = `call budget of ${BUDGET[src]} reached`;
    return stop();
  }
  calls[src]++;
  const res = await realFetch(input, init);
  if (res.status === 429 && src !== "other") {
    stopped[src] = `429 from ${host} (Retry-After ${res.headers.get("Retry-After") ?? "none"})`;
    return stop();
  }
  return res;
};

const { committeeMoney } = await tsImport("../lib/money/committee-money.ts", import.meta.url);
const started = Date.now();
const r = await committeeMoney(QUERY);
const elapsed = ((Date.now() - started) / 1000).toFixed(1);

const usd = (n) => (n === undefined ? "-" : `$${n.toLocaleString("en-US")}`);
const ch = (c) => (c.status === "checked" ? `${usd(c.total)} (${c.rows.length}${c.partial ? ", partial" : ""})` : c.status === "not_asked" ? "not asked" : `COULD NOT CHECK (read ${c.rowsRead.length})`);
const lastName = (m) => Object.keys(REFERENCE.employees).find((k) => m.name.endsWith(k)) ?? m.name.split(" ").at(-1);

console.log(`${r.committee.name} (${r.committee.code}) x ${r.company.clientName}, since ${r.since}; FEC periods ${r.twoYearPeriods.join(", ")}, LDA years ${r.ldaYears.join(", ")}`);
console.log(r.seats.note);
console.log("\n| Member | Committees | Employees (rows) | memo lines (rows) | Draft employees | PAC (rows) | Lobbyists name_on_form (rows) | near |");
console.log("|---|---|---|---|---|---|---|---|");
for (const m of r.members) {
  const k = lastName(m);
  const ref = REFERENCE.employees[k];
  const memo = m.employees.status === "checked" ? `${usd(m.employees.memo.total)} (${m.employees.memo.rows.length})` : "-";
  const near = m.lobbyists.status === "checked" ? `${m.lobbyists.near.length} (${usd(m.lobbyists.near.reduce((s, x) => s + x.amount, 0))})` : "-";
  console.log(`| ${m.name} (${m.party?.[0] ?? "?"}-${m.state}) | ${m.committees.map((c) => `${c.committee_id} ${c.designation}`).join(", ") || "none"} | ${ch(m.employees)} | ${memo} | ${ref === undefined ? "not in draft" : usd(ref)} | ${ch(m.pac)} | ${ch(m.lobbyists)} | ${near} |`);
}

const checked = (key) => r.members.filter((m) => m[key].status === "checked");
const total = (key) => checked(key).reduce((s, m) => s + m[key].total, 0);
console.log("\nPer-channel sums of the rows above (for this check only; the app shows no such figure):");
console.log(`  employees ${usd(total("employees"))} vs draft ${usd(REFERENCE.employeesSum)}; memo lines apart ${usd(checked("employees").reduce((s, m) => s + m.employees.memo.total, 0))}`);
console.log(`  pac ${usd(total("pac"))} vs draft ${usd(REFERENCE.pacTotal)}`);
const lobby = checked("lobbyists").flatMap((m) => m.lobbyists.rows);
console.log(`  lobbyists ${usd(total("lobbyists"))} vs draft ${usd(REFERENCE.lobbyistsTotal)}; of it, dated on or after the lobbyist's first named quarter ${usd(lobby.filter((x) => x.onOrAfterFirstNamed).reduce((s, x) => s + x.amount, 0))}; near lines ${usd(checked("lobbyists").reduce((s, m) => s + m.lobbyists.near.reduce((a, x) => a + x.amount, 0), 0))}`);
console.log(`\nEmployers as filed: ${r.employersAsFiled.map((e) => `"${e.employer}" x${e.rows}`).join(", ")}`);
console.log(`Lobbyists named on the company's LD-2 forms: ${r.lobbyistsNamed.length}; client names on those forms: ${[...new Set(r.lobbyistsNamed.flatMap((l) => l.clientNames))].join(" | ")}`);
console.log(`LD-203 lines since ${r.since} tied to no member: ${r.lobbyistGiftsElsewhere}`);
for (const m of r.members) for (const x of m.lobbyists.status === "checked" ? m.lobbyists.rows : []) console.log(`  lobbyist line: ${m.name} <- ${x.lobbyist.name} (${x.lobbyist.id}) ${usd(x.amount)} ${x.date} payee "${x.payee_name}" honoree "${x.honoree_name}" ${x.by} ${x.onOrAfterFirstNamed ? "" : "(before first named)"}`);
for (const m of r.members) for (const x of m.lobbyists.status === "checked" ? m.lobbyists.near : []) console.log(`  near: ${m.name} <- ${x.lobbyist.name} ${usd(x.amount)} ${x.date} payee "${x.payee_name}" honoree "${x.honoree_name}"`);
for (const m of r.members) for (const x of m.pac.status === "checked" ? m.pac.rows : []) console.log(`  pac line: ${m.name} <- ${x.committee_name} ${usd(x.amount)} ${x.date} ${x.pdf_url}`);
const VERBOSE = process.argv.includes("--rows");
if (VERBOSE) for (const m of r.members) for (const x of m.employees.status === "checked" ? [...m.employees.rows, ...m.employees.memo.rows] : []) console.log(`  employee line: ${m.name} <- ${x.committee_id} ${x.committee_name} ${usd(x.amount)} ${x.date} "${x.contributor_employer}" memo:${x.memo_code ?? "-"} ${x.filing_form}`);
for (const m of r.members) if (m.employees.status !== "checked") console.log(`  ${m.name} employees: ${m.employees.reason}`);
console.log(`\nCalls: FEC ${calls.fec}, lda.gov ${calls.lda}${calls.other ? `, other ${calls.other}` : ""}. Elapsed ${elapsed} s.`);
if (stopped.fec || stopped.lda) console.log(`STOPPED: ${JSON.stringify(stopped)}`);
if (out) writeFileSync(out, JSON.stringify(r, null, 2));
