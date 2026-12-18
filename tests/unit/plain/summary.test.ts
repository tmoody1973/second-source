// Task 31: the plain-English summary sentence, written by code from the panel's own facts, never by the model.
import { describe, expect, it } from "vitest";
import type { RecordRef } from "@/lib/domain";
import { panelFacts, type FactRow, type SubjectKind } from "@/lib/panel/facts";
import { billLine, monthsPhrase, periodWords, summarySentence } from "@/lib/plain/summary";

let n = 0;
const row = (o: Partial<FactRow> & { period?: string | null }): FactRow => {
  n += 1;
  const period = o.period === undefined ? "Q3 2026" : o.period;
  const m = period ? /^(Q(\d)|Mid-year|Year-end) (\d{4})$/.exec(period) : null;
  const key = m ? Number(m[3]) * 10 + (m[2] ? Number(m[2]) : m[1] === "Mid-year" ? 2 : 4) : null;
  return {
    ref: `lda:00000000-0000-0000-0000-${String(n).padStart(12, "0")}` as RecordRef,
    date: "2026-10-20",
    year: m ? Number(m[3]) : 2026,
    periodKey: key,
    typeCode: "Q3",
    typeWords: "Report",
    noActivity: false,
    replaces: 0,
    firm: { id: 1, name: "Continental Strategy" },
    client: { id: 2, name: "Anthropic" },
    amountUsd: 150000,
    amountKind: "income",
    onBehalfOf: false,
    lobbyists: [],
    ...o,
    period,
  };
};
const say = (subject: SubjectKind, name: string, rows: FactRow[], cut: { shown: number; total: number } | null = null) =>
  summarySentence(subject, name, rows, panelFacts(rows, subject, cut));

const BANNED = [/\blobb(y|ied|ying|ies) (for|against)\b/i, /\bto influence\b/i, /\b(bought|buys?|bribe\w*|motive|intent\w*|wants?|tried|tries|scheme|secret\w*|corrupt\w*|in exchange)\b/i];
const clean = (s: string) => {
  for (const b of BANNED) expect(s).not.toMatch(b);
  if (/\$/.test(s)) expect(s).toMatch(/\breported\b/);
};

describe("summarySentence: who filed", () => {
  it("an outside firm on a client's panel: the firm reported what the client paid it", () => {
    expect(say("client", "Anthropic", [row({})])).toBe("Continental Strategy, a lobbying firm, reported that Anthropic paid it $150,000 for lobbying from July to September 2026.");
  });

  it("the same filing on the firm's panel names the client too", () => {
    expect(say("registrant", "Continental Strategy", [row({})])).toBe("Continental Strategy, a lobbying firm, reported that Anthropic paid it $150,000 for lobbying from July to September 2026.");
  });

  it("an in-house filer reports its own spending, on its client panel and its registrant panel", () => {
    const own = [row({ firm: { id: 9, name: "Northwind Robotics" }, client: { id: 8, name: "Northwind Robotics" }, amountKind: "expenses", amountUsd: 410000 })];
    expect(say("client", "Northwind Robotics", own)).toBe("Northwind Robotics reported spending $410,000 on its own lobbying from July to September 2026.");
    expect(say("registrant", "Northwind Robotics", own)).toBe("Northwind Robotics reported spending $410,000 on its own lobbying from July to September 2026.");
  });

  it("an affiliate files expenses for the client: the filer is named, and the client is never said to have filed (review I1)", () => {
    const aff = { firm: { id: 50, name: "Northwind Government Affairs" }, client: { id: 51, name: "Northwind Holdings" }, amountKind: "expenses" as const, amountUsd: 300000, selfFiled: false };
    const one = [row(aff)];
    const want = "Northwind Government Affairs reported spending $300,000 on lobbying from July to September 2026, on a form that names Northwind Holdings as the client.";
    expect(say("client", "Northwind Holdings", one)).toBe(want);
    expect(say("registrant", "Northwind Government Affairs", one)).toBe(want);
    expect(say("client", "Northwind Holdings", [...one, row({ ...aff, period: "Q2 2026", amountUsd: 100000 })])).toBe(
      "Northwind Government Affairs reported spending $400,000 on lobbying from April to September 2026, on 2 forms that name Northwind Holdings as the client.",
    );
    expect(say("client", "Northwind Holdings", one)).not.toMatch(/^Northwind Holdings reported|its own/);
  });

  it("the filing's own self-filed mark wins over the names, either way (review I1)", () => {
    const own = row({ firm: { id: 9, name: "NORTHWIND ROBOTICS INC" }, client: { id: 8, name: "Northwind Robotics" }, amountKind: "expenses", amountUsd: 410000, selfFiled: true });
    expect(say("client", "Northwind Robotics", [own])).toBe("NORTHWIND ROBOTICS INC reported spending $410,000 on its own lobbying from July to September 2026.");
    const notOwn = row({ firm: { id: 9, name: "Northwind Robotics" }, client: { id: 8, name: "Northwind Robotics" }, amountKind: "expenses", amountUsd: 410000, selfFiled: false });
    expect(say("client", "Northwind Robotics", [notOwn])).toMatch(/on a form that names Northwind Robotics as the client\.$/);
  });

  it("several firms for one client: a total, the firms counted, never one firm credited with it", () => {
    const rows = [row({}), row({ firm: { id: 3, name: "Harbor Policy" }, amountUsd: 50000 })];
    expect(say("client", "Anthropic", rows)).toBe("2 lobbying firms reported that Anthropic paid them $200,000 in total for lobbying from July to September 2026.");
  });

  it("several clients for one firm: the firm reported being paid, with the clients counted", () => {
    const rows = [row({}), row({ client: { id: 4, name: "Other Co" }, amountUsd: 20000, period: "Q2 2026" })];
    expect(say("registrant", "Continental Strategy", rows)).toBe("Continental Strategy, a lobbying firm, reported being paid $170,000 by 2 clients for lobbying from April to September 2026.");
  });

  it("never writes '<client> reported paying <firm>', in any of the templates", () => {
    const all = [
      say("client", "Anthropic", [row({})]),
      say("registrant", "Continental Strategy", [row({})]),
      say("client", "Anthropic", [row({}), row({ firm: { id: 3, name: "Harbor Policy" } })]),
    ];
    for (const s of all) {
      expect(s).not.toMatch(/Anthropic reported/);
      expect(s).not.toMatch(/reported paying/);
    }
  });
});

describe("summarySentence: subcontracts", () => {
  const obo = row({ firm: { id: 5, name: "Second Firm" }, client: { id: 2, name: "Prime Firm on behalf of Anthropic" }, onBehalfOf: true, amountUsd: 30000 });

  it("on the client's panel an 'on behalf of' amount is not counted and is never 'X paid firm Y'", () => {
    const s = say("client", "Anthropic", [row({}), obo]);
    expect(s).toBe(
      "Continental Strategy, a lobbying firm, reported that Anthropic paid it $150,000 for lobbying from July to September 2026. " +
        "Another $30,000 was reported by a firm hired through another firm; it is not added in, so no dollar is counted twice.",
    );
    expect(s).not.toMatch(/paid Second Firm|Anthropic paid it \$30,000/);
  });

  it("on the firm's panel a subcontract counts as its pay, but the client is never named as the payer", () => {
    const s = say("registrant", "Second Firm", [obo]);
    expect(s).toBe("Second Firm, a lobbying firm, reported being paid $30,000 by 1 client for lobbying from July to September 2026.");
    expect(s).not.toMatch(/Anthropic paid/);
  });
});

describe("summarySentence: no amount, lobbyists, bills, cuts", () => {
  it("a missing amount gives a sentence with no figure", () => {
    const s = say("client", "Anthropic", [row({ amountUsd: null, amountKind: null, typeWords: "Registration", period: null })]);
    expect(s).toBe("Anthropic is named on 1 lobbying form, and none gives a dollar amount.");
    expect(s).not.toMatch(/\$/);
  });

  it("reports that give no figure are counted out loud, so the total does not read as the whole (review M1)", () => {
    const none = { amountUsd: null, amountKind: null } as const;
    const rows = [row({ amountUsd: 20000, period: "Q2 2026" }), row({ amountUsd: 20000 }), row({ ...none, period: "Q1 2026" }), row({ ...none, period: "Q4 2026" })];
    expect(say("client", "Anthropic", rows)).toBe(
      "Continental Strategy, a lobbying firm, reported that Anthropic paid it $40,000 for lobbying from April to September 2026. 2 of the forms give no dollar amount, so the total may be higher.",
    );
    expect(say("client", "Anthropic", [row({}), row({ ...none, period: "Q4 2026" })])).toMatch(/\. 1 of the forms gives no dollar amount, so the total may be higher\.$/);
    // A registration, or a report of no activity, has no amount to give: neither is counted as missing.
    const quiet = [row({}), row({ ...none, typeWords: "Registration", period: null }), row({ ...none, noActivity: true, period: "Q4 2026" })];
    expect(say("client", "Anthropic", quiet)).not.toMatch(/give(s)? no dollar amount/);
  });

  it("a lobbyist's sentence has no dollars, even when the filings have amounts", () => {
    const l = { id: 77, name: "Jane Roe" };
    const s = say("lobbyist", "Jane Roe", [row({ lobbyists: [l], period: "Q1 2025" }), row({ lobbyists: [l] })]);
    expect(s).toBe("Jane Roe is listed as a lobbyist on 2 lobbying forms filed by Continental Strategy, for work from January 2025 to September 2026.");
    expect(s).not.toMatch(/\$/);
  });

  it("a bill's sentence says who lobbied on it and never attaches dollars to the bill", () => {
    const rows = [row({}), row({ client: { id: 6, name: "Third Co" }, amountUsd: 999999 })];
    const s = say("bill", "S. 1367", rows);
    expect(s).toBe("2 organizations lobbied on S. 1367, on 2 lobbying forms, from July to September 2026. They are counted by the ID number on each form, so one that hired two firms counts twice.");
    expect(s).not.toMatch(/\$/);
  });

  it("one client name under two ids counts as two, and the sentence says how it counts (review I3)", () => {
    const rows = [row({ client: { id: 2, name: "Anthropic" } }), row({ firm: { id: 3, name: "Harbor Policy" }, client: { id: 7, name: "Anthropic" } })];
    expect(say("bill", "S. 1367", rows)).toMatch(/^2 organizations lobbied on S\. 1367, .* counted by the ID number on each form, so one that hired two firms counts twice\.$/);
  });

  it("a cut list says so", () => {
    const s = say("client", "Anthropic", [row({})], { shown: 40, total: 113 });
    expect(s).toMatch(/This counts only the 40 most recent of 113 lobbying forms\.$/);
  });

  it("the figure is the panel's own counted total (repeats counted once), not a recount", () => {
    const a = row({});
    const b = row({ date: "2026-10-22" }); // same firm, client, quarter, kind and amount: counted once (Task 22)
    const f = panelFacts([a, b], "client");
    expect(f.dollars?.total).toBe(150000);
    expect(summarySentence("client", "Anthropic", [a, b], f)).toContain("$150,000");
  });

  it("no template writes a banned word, and every dollar sentence says 'reported'", () => {
    const l = { id: 77, name: "Jane Roe" };
    const samples = [
      say("client", "Anthropic", [row({})]),
      say("registrant", "Continental Strategy", [row({}), row({ client: { id: 4, name: "Other Co" } })]),
      say("client", "Northwind Robotics", [row({ amountKind: "expenses" })]),
      say("lobbyist", "Jane Roe", [row({ lobbyists: [l] })]),
      say("bill", "S. 1367", [row({})]),
      say("client", "Anthropic", [row({ amountUsd: null, amountKind: null })]),
    ];
    for (const s of samples) clean(s ?? "");
  });
});

describe("monthsPhrase", () => {
  it("reads the filing periods as months", () => {
    expect(monthsPhrase(["Q3 2026"])).toBe("from July to September 2026");
    expect(monthsPhrase(["Q1 2025", "Q3 2026"])).toBe("from January 2025 to September 2026");
    expect(monthsPhrase(["Mid-year 2024"])).toBe("from January to June 2024");
    expect(monthsPhrase(["Year-end 2024", "Q1 2025"])).toBe("from July 2024 to March 2025");
    expect(monthsPhrase([])).toBeNull();
  });

  it("a period label reads as a month range, and other text is left alone", () => {
    expect(periodWords("Q3 2026")).toBe("July–September 2026");
    expect(periodWords("Year-end 2025")).toBe("July–December 2025");
    expect(periodWords("2026")).toBe("2026");
  });
});

describe("billLine", () => {
  const TODAY = "2026-12-17"; // the 119th Congress is in session until 2027-01-03
  const bill = (latest: string | null, actions: string[] = []) => ({
    congress: 119, type: "S", number: "1367", title: "NO FAKES Act of 2025",
    latestAction: latest === null ? null : { actionDate: "2025-04-09", text: latest },
    actions: actions.map((text) => ({ actionDate: "2025-04-09", text })),
  });

  it("number, official title and 'not passed yet' when the latest action is a referral", () => {
    expect(billLine(bill("Read twice and referred to the Committee on the Judiciary."), TODAY)).toBe(
      'S. 1367 is a bill in the 119th Congress titled "NO FAKES Act of 2025". A proposed law. Not passed yet.',
    );
  });

  it("a bill on the calendar has not passed either", () => {
    expect(billLine(bill("Placed on Senate Legislative Calendar under General Orders. Calendar No. 446."), TODAY)).toMatch(/Not passed yet\.$/);
  });

  it("says nothing about status when the latest action does not settle it", () => {
    for (const b of [bill(null), bill("Passed Senate without amendment by Unanimous Consent."), bill("Became Public Law No: 119-12."), bill("Referred to the House Committee.", ["Passed Senate."])]) {
      expect(billLine(b, TODAY)).toBe('S. 1367 is a bill in the 119th Congress titled "NO FAKES Act of 2025".');
    }
  });

  it("'not passed yet' only while the bill's Congress is in session (review I4)", () => {
    const referred = bill("Read twice and referred to the Committee on the Judiciary.");
    expect(billLine(referred, "2027-01-02")).toMatch(/Not passed yet\.$/);
    expect(billLine(referred, "2027-01-03")).toBe('S. 1367 is a bill in the 119th Congress titled "NO FAKES Act of 2025". It did not pass before the 119th Congress ended.');
    expect(billLine({ ...referred, congress: 118 }, TODAY)).toMatch(/118th Congress .*\. It did not pass before the 118th Congress ended\.$/);
    expect(billLine({ ...referred, congress: 118 }, TODAY)).not.toMatch(/yet/);
  });

  it("a resolution is called a resolution, never a proposed law, and a title's own full stop is not doubled", () => {
    const res = { congress: 119, type: "SRES", number: "514", title: 'A resolution designating November 2025 as "American Diabetes Month".', latestAction: { actionDate: "2025-11-20", text: "Referred to the Committee on the Judiciary." }, actions: [] };
    expect(billLine(res, TODAY)).toBe('S.Res. 514 is a resolution in the 119th Congress titled "A resolution designating November 2025 as "American Diabetes Month"."');
    expect(billLine({ ...res, type: "hjres", number: "7", title: "Joint resolution x" }, TODAY)).toBe('H.J.Res. 7 is a joint resolution in the 119th Congress titled "Joint resolution x". A proposed law. Not passed yet.');
    expect(billLine({ ...res, type: "sconres", number: "3", title: "A concurrent resolution y" }, TODAY)).toBe('S.Con.Res. 3 is a concurrent resolution in the 119th Congress titled "A concurrent resolution y".');
  });

  it("House bills read H.R.", () => {
    expect(billLine({ ...bill(null), type: "HR", number: "2794" }, TODAY)).toMatch(/^H\.R\. 2794 is a bill/);
  });
});
