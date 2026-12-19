import { beforeAll, describe, expect, it } from "vitest";
import { raiseLeads, leadIdFor } from "@/lib/leads/raise";
import type { HuntRow } from "@/lib/hunts";
import { activity, BANNED, filing, huntRows, loadFixture, templateWords, type Fixture } from "../checks/fixture";

let fx: Fixture;
let all: readonly HuntRow[];
beforeAll(async () => {
  const h = await huntRows(["peer_anomaly", "one_shot_whale", "boilerplate", "slip", "revolving_door", "foreign_principal"]);
  fx = h.fx;
  all = h.rows;
}, 120_000);

describe("raiseLeads", { timeout: 60_000 }, () => {
  it("turns every hunt row into an open lead citing its filing first, and no headline uses a banned word", () => {
    const leads = raiseLeads(all, { filings: fx.filings, activities: fx.activities });
    expect(leads).toHaveLength(all.length);
    expect(leads.length).toBeGreaterThan(3000);
    leads.forEach((l, i) => {
      expect(l.status).toBe("open");
      expect(l.droppedBy).toBeUndefined();
      expect(l.evidenceRefs[0]).toBe(`lda:${all[i].filingUuid}`);
      expect(l.headline.length).toBeGreaterThan(10);
      expect(BANNED.test(templateWords(l)), l.headline).toBe(false);
      expect(l.row).toEqual(all[i].row);
    });
  });

  it("the scan ignores filed record text and still catches a banned word in template text", () => {
    const entity = "CENTER FOR TRADE AGAINST WASTE";
    const filings = [filing({ filing_uuid: "L", registrant_id: "R1", client_id: "C1" })];
    const fp: HuntRow = { patternId: "foreign_principal", filingUuid: "L", row: { filing_uuid: "L", foreign_entity: entity, ownership_percentage: "30", country: "JP" } };
    const rd: HuntRow = { patternId: "revolving_door", filingUuid: "L", row: { filing_uuid: "L", lobbyist: "ANN ONE", covered_position: "x", government_entity: entity, match_kind: "chamber" } };
    for (const lead of raiseLeads([fp, rd], { filings })) {
      expect(lead.headline).toContain(entity);
      expect(BANNED.test(lead.headline)).toBe(true); // the record text itself trips the ban
      expect(BANNED.test(templateWords(lead))).toBe(false); // our words do not
    }
    // A stub headline whose template text, not record text, holds a banned word is still caught.
    const stub = { headline: `This is improper: ${entity}`, row: { foreign_entity: entity } };
    expect(templateWords(stub)).not.toContain("CENTER");
    expect(BANNED.test(templateWords(stub))).toBe(true);
  });

  it("gives each lead its pattern's plain name", () => {
    const leads = raiseLeads(all, { filings: fx.filings, activities: fx.activities });
    const names = new Map(leads.map((l) => [l.patternId, l.plainName]));
    expect(names.get("peer_anomaly")).toBe("Spending far outside this filer's normal");
    expect(names.get("revolving_door")).toBe("Former official now lobbying");
    expect(names.size).toBe(5); // the answer key has no whale rows
  });

  it("ids are uuid-shaped (version 5), stable across runs and across key order, and differ by pattern and row", () => {
    const a = raiseLeads(all, { filings: fx.filings, activities: fx.activities });
    const b = raiseLeads(all, { filings: fx.filings, activities: fx.activities });
    expect(a.map((l) => l.id)).toEqual(b.map((l) => l.id));
    for (const l of a) expect(l.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const r = all[0];
    const reversed = Object.fromEntries(Object.entries(r.row).reverse());
    expect(leadIdFor(r.patternId, reversed)).toBe(leadIdFor(r.patternId, r.row));
    expect(leadIdFor("slip", r.row)).not.toBe(leadIdFor(r.patternId, r.row));
    expect(leadIdFor(r.patternId, { ...r.row, filing_uuid: "x" })).not.toBe(leadIdFor(r.patternId, r.row));
  });

  it("subjects are filed ids by pattern (rule 3)", () => {
    const one = (p: HuntRow["patternId"], uuid: string, who?: string) => {
      const hr = all.find((r) => r.patternId === p && r.filingUuid === uuid && (!who || r.row.lobbyist === who));
      if (!hr) throw new Error(`${p} ${uuid}`);
      return raiseLeads([hr], { filings: fx.filings, activities: fx.activities })[0];
    };
    expect(one("peer_anomaly", "cf029e6d-05a0-4451-9efa-8444890a9ec0").subjectNodeId).toBe("registrant:400599826");
    expect(one("foreign_principal", "0200656a-c22b-464c-a506-6fe1932e4dde").subjectNodeId).toBe("client:70592");
    expect(one("revolving_door", "3754d07c-7ecc-4531-85c0-e4c3de7642a6", "JONATHAN BURKS").subjectNodeId).toBe("lobbyist:155570");
    const slip = all.find((r) => r.patternId === "slip");
    const bp = all.find((r) => r.patternId === "boilerplate");
    expect(raiseLeads([slip as HuntRow], { filings: fx.filings })[0].subjectNodeId).toMatch(/^registrant:\d+$/);
    expect(raiseLeads([bp as HuntRow], { filings: fx.filings })[0].subjectNodeId).toMatch(/^registrant:\d+$/);
  });

  it("whale subjects are client ids; revolving-door falls back to the registrant when the lobbyist id is not exactly one", () => {
    const filings = [filing({ filing_uuid: "L", registrant_id: "R1", client_id: "C1" })];
    const whale: HuntRow = { patternId: "one_shot_whale", filingUuid: "L", row: { filing_uuid: "L", group_key: "X", group_count: "1", group_sum: "5000000", sum_percentile_rank: "99.0", measure: "income", measure_value: "5000000", filing_year: "2026", filing_period: "first_quarter" } };
    expect(raiseLeads([whale], { filings })[0].subjectNodeId).toBe("client:C1");
    const rd: HuntRow = { patternId: "revolving_door", filingUuid: "L", row: { filing_uuid: "L", lobbyist: "ANN ONE", covered_position: "x", government_entity: "y", match_kind: "chamber" } };
    const act = (id: string, last = "ONE") => activity({ filing_uuid: "L", lobbyist_id: id, lobbyist_first_name: "ANN", lobbyist_last_name: last });
    expect(raiseLeads([rd], { filings, activities: [act("5")] })[0].subjectNodeId).toBe("lobbyist:5");
    expect(raiseLeads([rd], { filings, activities: [act("5"), act("5")] })[0].subjectNodeId).toBe("lobbyist:5");
    expect(raiseLeads([rd], { filings, activities: [act("5"), act("6")] })[0].subjectNodeId).toBe("registrant:R1");
    expect(raiseLeads([rd], { filings, activities: [act("5", "TWO")] })[0].subjectNodeId).toBe("registrant:R1");
    expect(raiseLeads([rd], { filings })[0].subjectNodeId).toBe("registrant:R1");
  });

  it("a slip amendment_pair also cites the paired original", () => {
    const hr = all.find((r) => r.patternId === "slip" && r.row.kind === "amendment_pair");
    if (!hr) throw new Error("no amendment_pair row");
    const l = raiseLeads([hr], { filings: fx.filings })[0];
    expect(l.evidenceRefs).toEqual([`lda:${hr.filingUuid}`, `lda:${hr.row.paired_filing_uuid}`]);
  });

  it("a row whose filing is not in the tables throws an Error naming the uuid", () => {
    const hr: HuntRow = { patternId: "peer_anomaly", filingUuid: "nope-1", row: { filing_uuid: "nope-1" } };
    expect(() => raiseLeads([hr], { filings: [] })).toThrow(/nope-1/);
    void loadFixture;
  });
});
