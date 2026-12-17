// Task 24b, rule 2: the bill the agent looked up is on the map even when the model leaves its box out. The server adds it from the
// bill's record, and its line goes solid only because checkLink finds the bill's number in the filing.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import type { SessionFn } from "@/lib/ask/session";
import { putRecords, type SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";
import { asRecord } from "../map/helpers";
import { events, post } from "./ask-helpers";

const RIAA = asRecord(JSON.parse(readFileSync("tests/fixtures/lda/filings/00378105-c9a7-4056-9518-092b71a301a1.json", "utf8")) as LdaFiling);
const BILL_RECORD: SourceRecord = {
  ref: "congress:119-s-1367", source: "congress", nativeId: "119-s-1367", url: "https://www.congress.gov/bill/119th-congress/senate-bill/1367",
  fetchedAt: "2026-12-14T00:00:00.000Z",
  payload: { congress: 119, type: "S", number: "1367", title: "NO FAKES Act of 2025", sponsors: [], cosponsors: [], committees: [], actions: [], latestAction: null },
};
const REPLY = [
  "root = Stack([map, panel])",
  "map = MapCanvas([n1, n2], [l1])",
  'n1 = MapNode("registrant:48827", "lobbying_firm", "OGR", null, "tentative")',
  'n2 = MapNode("client:155665", "organization", "RECORDING INDUSTRY ASSOCIATION OF AMERICA", null, "tentative")',
  `l1 = MapLink("registrant:48827", "client:155665", "hired", "${RIAA.ref}", "tentative", null, null, "2026-04-20")`,
  'panel = Panel("NO FAKES filers", [t])',
  't = TextBlock("A record-based sentence.")',
].join("\n");
const FIRST = { kind: "first_answer", person: "reporter", question: "Who started lobbying on the NO FAKES bills this year?" } as const;

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
  await putRecords(db, [RIAA, BILL_RECORD]);
}, 60_000);

const mapText = (es: Awaited<ReturnType<typeof events>>) => es.flatMap((e) => (e.type === "statements" && e.target === "map" ? [e.text] : [])).join("");

describe("POST /api/ask: the asked-about bill", () => {
  it("adds the bill the agent looked up, from its record, with a solid line from the filing that names it", async () => {
    const session: SessionFn = async function* (req) {
      req.onBill?.({ congress: 119, type: "s", number: 1367 });
      yield REPLY;
    };
    const map = mapText(await events(await post(db, session, FIRST)));
    expect(map).toContain('MapNode("bill:s1367-119", "bill", "S. 1367 NO FAKES Act of 2025"');
    expect(map).toMatch(/MapLink\("client:155665", "bill:s1367-119", "lobbied_on", "lda:00378105-c9a7-4056-9518-092b71a301a1", "ground_truth"/);
  });

  it("adds nothing when the agent looked up no bill", async () => {
    const session: SessionFn = async function* () {
      yield REPLY;
    };
    expect(mapText(await events(await post(db, session, FIRST)))).not.toContain("bill:");
  });
});
