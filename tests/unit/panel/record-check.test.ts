// Final review, Important 4: panel refs, amounts and phone numbers were checked for shape only, so a made-up lda:<uuid> rendered
// as a filing chip beside an invented amount or a real person's phone number. A model-written panel statement now needs every ref
// on file, a single-record amount the record shows, and a phone number its cited record carries.
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { putRecords } from "@/lib/records/cache";
import { vetPanelStatement } from "@/lib/ask/leads";

const FILING = "lda:3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a11";
const INVENTED = "lda:00000000-0000-4000-8000-00000000dead";
let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await putRecords(db, [{
    ref: FILING, source: "lda", nativeId: FILING.slice(4), url: "https://lda.gov/x", fetchedAt: "2026-12-17T00:00:00.000Z",
    payload: { income: "40000.00", filing_year: 2026, client: { id: 9000000 }, registrant: { name: "R LLC", contact_telephone: "(202) 555-0143" } },
  }]);
}, 60_000);

const vet = (text: string) => vetPanelStatement(db, text, new Set());
const kept = (text: string) => ({ type: "statements", target: "panel", text });

describe("a model-written panel statement's records", () => {
  it("a ref on file and an amount the record shows pass as written", async () => {
    const t = `led = Ledger([{date: "2026-04-20", from: "A", to: "R LLC", amountUsd: 40000, amountLabel: "whole filing", sourceRef: "${FILING}"}])\n`;
    expect(await vet(t)).toEqual(kept(t));
  });

  it("a ref the app does not hold drops the statement", async () => {
    const t = `chip = SourceChip("${INVENTED}", "Q1 2026 report")\n`;
    expect(await vet(t)).toEqual({ type: "statement_dropped", name: "chip", reason: "record_not_on_file", component: "SourceChip" });
  });

  it("an amount its record does not show drops the statement", async () => {
    const t = `led = Ledger([{date: "2026-04-20", from: "A", to: "R LLC", amountUsd: 90000, amountLabel: "whole filing", sourceRef: "${FILING}"}])\n`;
    expect(await vet(t)).toMatchObject({ type: "statement_dropped", name: "led", reason: "record_does_not_show_value" });
  });

  it("a phone number passes only when its cited record carries it", async () => {
    const ok = `calls = CallSheet([{name: "R LLC", role: "registrant", facts: [{text: "Filed Q1 2026", sourceRef: "${FILING}"}], phone: "202-555-0143", phoneSourceRef: "${FILING}"}])\n`;
    expect(await vet(ok)).toEqual(kept(ok));
    const made = ok.replace("202-555-0143", "202-555-0199");
    expect(await vet(made)).toMatchObject({ type: "statement_dropped", name: "calls", reason: "record_does_not_show_value" });
    const bare = ok.replace(`, phoneSourceRef: "${FILING}"`, "");
    expect(await vet(bare)).toMatchObject({ type: "statement_dropped", name: "calls", reason: "record_does_not_show_value" });
  });

  // Security review I3.
  it("an amount is matched only against the record's amount fields, never its year or an id", async () => {
    for (const n of [2026, 9000000]) {
      const t = `led = Ledger([{date: "2026-04-20", from: "A", to: "R LLC", amountUsd: ${n}, amountLabel: "whole filing", sourceRef: "${FILING}"}])\n`;
      expect(await vet(t)).toMatchObject({ type: "statement_dropped", name: "led", reason: "record_does_not_show_value" });
    }
  });

  it("a StatTile, Bars or PeerComparison the model writes is dropped in a first answer too, even beside a real ref", async () => {
    const tile = `t = StatTile(9000000, "USD", "Income", "${FILING}")\n`;
    expect(await vet(tile)).toMatchObject({ type: "statement_dropped", name: "t", reason: "model_wrote_figure", component: "StatTile" });
    const peers = `p = PeerComparison({name: "R LLC", value: 9000000, sourceRef: "${FILING}"}, [], "income", "USD")\n`;
    expect(await vet(peers)).toMatchObject({ type: "statement_dropped", name: "p", reason: "model_wrote_figure", component: "PeerComparison" });
    const bars = `b = Bars("income", "USD", [{label: "Q1", value: 9000000, sourceRef: "${FILING}"}])\n`;
    expect(await vet(bars)).toMatchObject({ type: "statement_dropped", name: "b", reason: "model_wrote_figure", component: "Bars" });
  });

  it("a statement the check cannot read is dropped, never passed on unvetted", async () => {
    // lang-core's parser is lenient; a line it finds no statement in is what shapeOf cannot read.
    expect(await vet(`= Ledger([{date: "2026-04-20", amountUsd: 90000, sourceRef: "${FILING}"}])\n`)).toMatchObject({ type: "statement_dropped", name: "", reason: "malformed" });
  });
});
