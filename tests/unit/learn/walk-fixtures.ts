// Task 32b: small hand-built fact rows for the walkthrough's missing-piece cases, test-only: the names echo S. 1367 filers, but
// the ids, uuids and amounts are made up for the shape under test, one piece at a time. None of it reaches the app.
import type { RecordRef } from "@/lib/domain";
import type { FactRow } from "@/lib/panel/facts";
import type { WalkBill, WalkInput } from "@/lib/learn/walk";

export const PRINT = /^https:\/\/lda\.gov\/filings\/public\/filing\/([0-9a-f-]{36})\/print\/$/;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type RowSpec = { n: number; firm: [number, string]; client: [number, string]; usd?: number | null; kind?: "income" | "expenses"; period?: string; date?: string; self?: boolean };
export const row = (s: RowSpec): FactRow => {
  const period = s.period ?? "Q3 2026";
  const usd = s.usd === undefined ? 20000 : s.usd;
  return {
    ref: `lda:${uuid(s.n)}` as RecordRef,
    date: s.date ?? "2026-10-20",
    year: Number(period.slice(3)),
    period,
    periodKey: Number(period.slice(3)) * 10 + Number(period[1]),
    typeCode: period.slice(0, 2),
    typeWords: "Report",
    noActivity: false,
    replaces: 0,
    firm: { id: s.firm[0], name: s.firm[1] },
    client: { id: s.client[0], name: s.client[1] },
    amountUsd: usd,
    amountKind: usd === null ? null : (s.kind ?? (s.self ? "expenses" : "income")),
    onBehalfOf: false,
    selfFiled: s.self ?? false,
    lobbyists: [],
  };
};

export const BILL: WalkBill = {
  type: "S", number: "1367", congress: 119, title: "NO FAKES Act of 2025", url: "https://www.congress.gov/bill/119th-congress/senate-bill/1367",
  summary: "This bill creates a federal intellectual property right.", latest: { date: "2025-04-09", text: "Read twice and referred to the Committee on the Judiciary." },
  actions: [{ text: "Read twice and referred to the Committee on the Judiciary." }, { text: "Introduced in Senate" }], read: "2026-12-17",
};

export const THORN: [number, string] = [400534596, "THORN RUN PARTNERS"];
export const ROWS = [
  row({ n: 1, firm: THORN, client: [192569, "ASCAP"], usd: 110000 }),
  row({ n: 2, firm: [7, "AKIN"], client: [8, "SPOTIFY USA INC."], usd: 60000, period: "Q2 2026", date: "2026-07-20" }),
  row({ n: 3, firm: [9, "AMAZON.COM SERVICES LLC"], client: [10, "AMAZON.COM SERVICES LLC"], usd: 4000000, self: true }),
];

export const base = (over: Partial<WalkInput> = {}): WalkInput => ({
  from: "bill", question: "Who lobbied on the NO FAKES Act (S. 1367)?", bill: BILL, rows: ROWS, onRecord: null, searchCut: null, leftOff: 0, otherBills: [], none: "no_records", today: "2026-12-17", search: null, ...over,
});

