// Task 32a: writes lib/learn/no-fakes.json, the saved records behind the "New to this?" story, from a fresh Phase 0 B8 pull
// (scripts/phase0/pub-b8.mjs: eight phrase searches on lda.gov, joined, checked locally, amendments replacing originals) and
// the Congress.gov records for S. 1367. No model, no guessing: every name, count and amount on the screens comes from here.
// Usage: node scripts/learn/build-no-fakes.mjs <dir holding pub-b8-table.json, pub-b8-filings.json, congress-s1367.json> <retrieved YYYY-MM-DD>
import { readFileSync, writeFileSync } from "node:fs";

const [dir, retrieved] = process.argv.slice(2);
if (!dir || !/^\d{4}-\d{2}-\d{2}$/.test(retrieved ?? "")) throw new Error("usage: build-no-fakes.mjs <dir> <YYYY-MM-DD>");
const read = (f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
const Q = { first_quarter: "Q1", second_quarter: "Q2", third_quarter: "Q3", fourth_quarter: "Q4" };

const table = read("pub-b8-table.json").filter((x) => x.bills_named.includes("s1367"));
const filings = new Map(read("pub-b8-filings.json").map((f) => [f.filing_uuid, f]));
const cg = read("congress-s1367.json");

const report = (x) => ({
  uuid: x.filing_uuid,
  period: `${Q[x.period]} ${x.year}`,
  posted: x.dt_posted,
  filer: x.registrant,
  filerId: x.registrant_id,
  clientId: x.client_id,
  amount: x.income ?? x.expenses ?? null,
  kind: x.income != null ? "income" : x.expenses != null ? "expenses" : null,
});
const byName = new Map();
for (const x of table) byName.set(x.client, [...(byName.get(x.client) ?? []), report(x)]);
const names = [...byName].map(([name, reports]) => ({ name, reports: reports.sort((a, b) => b.posted.localeCompare(a.posted)) })).sort((a, b) => a.name.localeCompare(b.name));

const THREAD = "2c1035f1-a221-49ff-92f7-df83353e5c0e"; // ASCAP via Thorn Run, Q3 2026 (SCENARIO-RESULTS B8, B10)
const f = filings.get(THREAD);
if (!f || !table.some((x) => x.filing_uuid === THREAD)) throw new Error("the thread's filing is not in the pull");
const act = f.lobbying_activities.find((a) => /S\.?\s?1367\b/.test(a.description ?? ""));
const thread = {
  uuid: THREAD,
  client: f.client.name,
  clientId: f.client.id,
  short: "ASCAP",
  firm: f.registrant.name,
  firmId: f.registrant.id,
  period: `${Q[f.filing_period]} ${f.filing_year}`,
  posted: f.dt_posted,
  amount: f.income,
  kind: "income",
  activities: f.lobbying_activities.length,
  issue: act.general_issue_code_display,
  activity: act.description,
  lobbyists: act.lobbyists.map((l) => `${l.lobbyist.first_name} ${l.lobbyist.last_name}`),
  contacted: act.government_entities.map((g) => g.name),
};

const bill = cg["bill/119/s/1367"].bill;
const summary = cg["bill/119/s/1367/summaries"].summaries[0];
const firstSentence = summary.text.replace(/<[^>]+>/g, "\n").split("\n").map((s) => s.trim()).filter(Boolean)[1];
const namesakes = ["bill/119/hr/2794", "bill/119/s/4591", "bill/119/hr/8915"].map((p) => ({ type: cg[p].bill.type, number: cg[p].bill.number, title: cg[p].bill.title, source: `https://api.congress.gov/v3/${p}` }));

const out = {
  note: "Saved records for the Task 32a story. Amounts are whole-filing income or expenses, across every issue on the report, never spend on S. 1367.",
  retrieved,
  method: "lda.gov filings for 2025 and 2026 found by eight phrase searches, joined, kept only when an activity names S. 1367 itself, amendments replacing originals (Phase 0 B8 and C1).",
  bill: {
    congress: bill.congress, type: bill.type, number: bill.number, title: bill.title,
    introduced: bill.introducedDate,
    latestAction: { date: bill.latestAction.actionDate, text: bill.latestAction.text },
    actions: cg["bill/119/s/1367/actions"].actions.map((a) => ({ date: a.actionDate, text: a.text })),
    summary: firstSentence,
    // Plain words for that sentence, written by hand once and shown beside the quote it shortens (Task 32a).
    gloss: "A proposed law about AI-made copies of a person’s voice or face.",
    summarySource: "https://api.congress.gov/v3/bill/119/s/1367/summaries",
    url: bill.legislationUrl,
    source: "https://api.congress.gov/v3/bill/119/s/1367",
    namesakes,
  },
  featured: ["AMAZON.COM SERVICES LLC", "GOOGLE CLIENT SERVICES LLC", "META PLATFORMS, INC. AND VARIOUS SUBSIDIARIES", "MICROSOFT CORPORATION", "DISNEY WORLDWIDE SERVICES INC", "SPOTIFY USA INC.", "SAG-AFTRA", "NATIONAL FOOTBALL LEAGUE PLAYERS ASSOCIATION"],
  inHouse: "AMAZON.COM SERVICES LLC",
  thread,
  names,
};
for (const n of out.featured) if (!byName.has(n)) throw new Error(`featured name not in the pull: ${n}`);
writeFileSync(new URL("../../lib/learn/no-fakes.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
console.log({ names: names.length, reports: table.length, thread: thread.amount, summary: firstSentence });
