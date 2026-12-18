// Read-only live check of lib/money/committee-money.ts (decisions 053, 054): Senate Banking (SSBK) x Anthropic, since 2025-01-01.
// Run: node --env-file=/path/to/.env.local scripts/verify-committee-money.mjs [--rows] [--out /path/result.json]
// Reads OpenFEC and lda.gov only. Never prints a key. Stops (does not retry) on the first 429, and past a call budget of
// 85 FEC (60 + 25 for the joint committees filed under no candidate, decision 056) and 120 lda.gov requests: from then on every request answers as a 429 that asks for a longer wait than the app
// holds for, so the source functions give up and say "could not check".
import { writeFileSync } from "node:fs";
import { tsImport } from "tsx/esm/api";

const BUDGET = { fec: 85, lda: 120 };
const { companyBySlug } = await tsImport("../lib/money/companies.ts", import.meta.url);
const anthropic = companyBySlug("anthropic");
// Only the first spelling is asked: OpenFEC matches employers by words, so "ANTHROPIC" also returns "ANTHROPIC PBC" and "ANTHROPIC, PBC" rows
// (the other two spellings only repeat those queries and would triple the FEC calls past the budget).
// Developer tool: the PAC id is passed by hand (the app supplies one only after a person confirms it, decision 055).
const QUERY = {
  committeeCode: "SSBK",
  company: { clientName: anthropic.clientName, clientNames: anthropic.clientNames, employerSpellings: anthropic.employerSpellings.slice(0, 1), pacCommitteeId: "C00946111" },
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

const usd = (n) => (n === undefined || n === null ? "-" : `$${n.toLocaleString("en-US")}`);
const ch = (c) => (c.status === "checked" ? `${usd(c.total)} (${(c.rows ?? c.committees).length}${c.partial ? ", partial" : ""})` : c.status === "not_asked" ? "not asked" : `COULD NOT CHECK: ${c.reason}`);
const lastName = (m) => Object.keys(REFERENCE.employees).find((k) => m.name.endsWith(k)) ?? m.name.split(" ").at(-1);
const add = (xs) => Math.round(xs.reduce((s, x) => s + x, 0) * 100) / 100;
const ok = (c) => c.status === "checked";

console.log(`${r.committee.name} (${r.committee.code}) x ${r.company.clientName}, since ${r.since}; FEC periods ${r.twoYearPeriods.join(", ")}, LDA years ${r.ldaYears.join(", ")}`);
console.log(r.seats.note);
console.log("\n| Member | Employees (rows) | memo apart | viaJoint | Employees + viaJoint (check only) | Draft employees | PAC as filed (rows) | PAC received side | Lobbyists (rows) | before_named | otherItems | near | unread |");
console.log("|---|---|---|---|---|---|---|---|---|---|---|---|---|");
for (const m of r.members) {
  const ref = REFERENCE.employees[lastName(m)];
  const e = m.employees, j = m.viaJoint, p = m.pac, l = m.lobbyists;
  const both = ok(e) && ok(j) ? usd(add([e.total, j.total])) : "-";
  const joint = ok(j) ? `${usd(j.total)}${j.committees.length ? ` (${j.committees.map((c) => `${c.name} ${c.committee_id}`).join("; ")})` : ""}${j.shared.length ? `; shared: ${j.shared.map((c) => c.name).join(", ")}` : ""}` : ch(j);
  console.log(`| ${m.name} (${m.party?.[0] ?? "?"}-${m.state}) | ${ch(e)} | ${ok(e) ? usd(e.memo.total) : "-"} | ${joint} | ${both} | ${ref === undefined ? "not in draft" : usd(ref)} | ${ch(p)} | ${ok(p) ? usd(p.receivedSideTotal) : "-"} | ${ch(l)} | ${ok(l) ? usd(l.before_named.total) : "-"} | ${ok(l) ? l.otherItems.map((o) => `${o.type} ${usd(o.total)}`).join("; ") || "-" : "-"} | ${ok(l) ? `${l.near.length} (${usd(add(l.near.map((x) => x.amount)))})` : "-"} | ${ok(l) ? l.unreadLobbyists.length : "-"} |`);
}

const total = (key, f = (c) => c.total) => add(r.members.filter((m) => ok(m[key])).map((m) => f(m[key])));
console.log("\nPer-channel sums of the rows above (for this check only; the app shows no such figure):");
console.log(`  employees ${usd(total("employees"))}; viaJoint ${usd(total("viaJoint"))}; the two side by side ${usd(add([total("employees"), total("viaJoint")]))} vs draft ${usd(REFERENCE.employeesSum)}; memo lines apart ${usd(total("employees", (c) => c.memo.total))}`);
for (const c of r.sharedJointCommittees) console.log(`  shared joint committee ${c.name} ${c.committee_id}: ${usd(c.total)} (${c.rows.length} rows), transfers to ${c.transfersTo.join(", ")}`);
console.log(`  pac as the PAC filed it ${usd(total("pac"))} vs draft ${usd(REFERENCE.pacTotal)}; received side (cross-check) ${usd(total("pac", (c) => c.receivedSideTotal ?? 0))}`);
console.log(`  lobbyists (FECA, on or after first named) ${usd(total("lobbyists"))} vs draft ${usd(REFERENCE.lobbyistsTotal)}; before_named ${usd(total("lobbyists", (c) => c.before_named.total))}; otherItems ${usd(total("lobbyists", (c) => add(c.otherItems.map((o) => o.total))))}; near ${usd(total("lobbyists", (c) => add(c.near.map((x) => x.amount))))}; unlinked rows ${total("lobbyists", (c) => c.unlinked.count)}`);
const u = r.unattributed;
console.log(`\nJoint committees FEC files under no candidate (apart, credited to no member): ${u.status === "checked" ? `${usd(u.total)} in ${u.rows.length} committee(s)${u.partial ? ", partial" : ""}` : `COULD NOT CHECK: ${u.reason}`}`);
if (u.status === "checked") for (const c of u.rows) console.log(`  ${c.committeeName} ${c.committeeId} (${c.designation}): ${usd(c.amountUsd)} in ${c.rowCount} rows; unlinked rows ${c.unlinked.count}${c.rows.map((x) => `\n    ${usd(x.amount)} ${x.date} sub_id ${x.sub_id} ${x.pdf_url}`).join("")}`);
console.log(`\nEmployers as filed: ${r.employersAsFiled.map((e) => `"${e.employer}" x${e.rows}`).join(", ")}`);
console.log(`Lobbyists named on the company's LD-2 forms: ${r.lobbyistsNamed.length}; client names on those forms: ${[...new Set(r.lobbyistsNamed.flatMap((l) => l.clientNames))].join(" | ")}`);
console.log(`Near clients (not counted): ${r.nearClients.map((c) => `${c.id} "${c.name}"`).join(", ") || "none"}`);
console.log(`LD-203 lines since ${r.since} tied to no member: ${r.lobbyistGiftsElsewhere}`);
const lob = r.members.find((m) => ok(m.lobbyists))?.lobbyists;
if (lob) console.log(`Lobbyist rule: ${lob.rule}${lob.unreadLobbyists.length ? `\nUnread lobbyists: ${lob.unreadLobbyists.map((u) => `${u.name} (${u.id}) ${u.reason}`).join(", ")}` : ""}`);
const VERBOSE = process.argv.includes("--rows");
for (const m of r.members) {
  const l = m.lobbyists;
  if (ok(l)) for (const x of [...l.rows, ...l.before_named.rows]) console.log(`  lobbyist line: ${m.name} <- ${x.lobbyist.name} (${x.lobbyist.id}) ${usd(x.amount)} ${x.date} payee "${x.payee_name}" honoree "${x.honoree_name}" ${x.by}${x.onOrAfterFirstNamed ? "" : " (before_named)"}`);
  if (ok(l)) for (const o of l.otherItems) for (const x of o.rows) console.log(`  other item: ${m.name} <- ${x.lobbyist.name} ${o.type} ${usd(x.amount)} ${x.date} payee "${x.payee_name}"`);
  if (ok(m.pac)) for (const x of m.pac.rows) console.log(`  pac line: ${m.name} <- ${x.recipient_name} ${x.recipient_committee_id} ${usd(x.amount)} ${x.date} ${x.pdf_url}`);
  if (VERBOSE && ok(l)) for (const x of l.near) console.log(`  near: ${m.name} <- ${x.lobbyist.name} ${usd(x.amount)} ${x.date} payee "${x.payee_name}" honoree "${x.honoree_name}"`);
  if (VERBOSE && ok(m.employees)) for (const x of [...m.employees.rows, ...m.employees.memo.rows]) console.log(`  employee line: ${m.name} <- ${x.committee_id} ${usd(x.amount)} ${x.date} "${x.contributor_employer}" memo:${x.memo_code ?? "-"}`);
  for (const key of ["employees", "viaJoint", "pac", "lobbyists"]) if (m[key].status === "could_not_check") console.log(`  ${m.name} ${key}: ${m[key].reason}${m[key].detail ? ` (${m[key].detail})` : ""}`);
}
console.log(`\nCalls: FEC ${calls.fec}, lda.gov ${calls.lda}${calls.other ? `, other ${calls.other}` : ""}. Elapsed ${elapsed} s.`);
if (stopped.fec || stopped.lda) console.log(`STOPPED: ${JSON.stringify(stopped)}`);
if (out) writeFileSync(out, JSON.stringify(r, null, 2));
