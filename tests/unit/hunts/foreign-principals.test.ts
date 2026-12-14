import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { FOREIGN_PRINCIPAL_COLUMNS, foreignPrincipals } from "@/lib/hunts/foreign-principals";
import { parseCsv, readCsv, toCsvValue } from "@/lib/hunts/csv";
import type { FilingRow, ForeignRow } from "@/lib/hunts/parse";

const FIX = fileURLToPath(new URL("../../fixtures/", import.meta.url));
const KEY = fileURLToPath(new URL("../../../scripts/phase0/out/answer-key/hunts_2026_quoted_ai/", import.meta.url));

function parseRows(text: string): Record<string, string>[] {
  const [header, ...body] = parseCsv(text);
  return body.map((cells) => Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ""])));
}

let filings: readonly FilingRow[];
let foreign: readonly ForeignRow[];
let want: readonly Record<string, string>[];
beforeAll(async () => {
  filings = (await readCsv(FIX + "answer-key/filings.csv.gz")) as unknown as FilingRow[];
  foreign = (await readCsv(FIX + "answer-key/foreign_and_affiliated.csv.gz")) as unknown as ForeignRow[];
  want = parseRows(readFileSync(KEY + "foreign_principals.csv", "utf8"));
});

describe("foreign_principals parity with the toolkit answer key", { timeout: 60_000 }, () => {
  it("returns the 20 rows of foreign_principals.csv, every column equal, in key order", () => {
    const got = foreignPrincipals(filings, foreign);
    expect(got).toHaveLength(20);
    expect(want).toHaveLength(20);
    const bad: string[] = [];
    want.forEach((row, i) => {
      for (const c of FOREIGN_PRINCIPAL_COLUMNS) {
        if (toCsvValue(got[i]?.[c]) !== toCsvValue(row[c])) {
          bad.push(`row ${i} (${row.filing_uuid}) ${c}: ${JSON.stringify(got[i]?.[c])} != ${JSON.stringify(row[c])}`);
        }
      }
    });
    expect(bad.slice(0, 5), `${bad.length} mismatches`).toEqual([]);
  });

  it("includes the FANUC AMERICA filing with its foreign entity, ownership and country", () => {
    const r = foreignPrincipals(filings, foreign).find((x) => x.filing_uuid === "0200656a-c22b-464c-a506-6fe1932e4dde");
    expect(r).toMatchObject({
      client_name: "FANUC AMERICA CORPORATION", registrant_name: "DLA PIPER LLP (US)",
      foreign_entity: "FANUC CORPORATION", ownership_percentage: "100.00", country: "JP", fara_check: "pending",
    });
  });
});

describe("foreign_principals rules on small inputs", () => {
  const filing = { filing_uuid: "f1", client_name: "C", registrant_name: "R", foreign_entities: "Acme Ltd; ; Beta GmbH", filing_document_url: "https://x/f1" };

  it("keeps only kind foreign_entity rows, never affiliated organizations", () => {
    const rows = foreignPrincipals([filing], [
      { filing_uuid: "f1", kind: "affiliated_organization", name: "Aff" },
      { filing_uuid: "f1", kind: "foreign_entity", name: "Zed" },
    ]);
    expect(rows.map((r) => r.foreign_entity)).toEqual(["Zed"]);
    expect(rows[0].filing_document_url).toBe("https://x/f1");
  });

  it("an empty foreign table is a result of zero rows; a missing one falls back to the filing's own list", () => {
    expect(foreignPrincipals([filing], [])).toEqual([]);
    expect(foreignPrincipals([filing]).map((r) => r.foreign_entity)).toEqual(["Acme Ltd", "Beta GmbH"]);
  });

  it("a foreign row whose filing is unknown cites the LDA print page", () => {
    const [r] = foreignPrincipals([], [{ filing_uuid: "zz", kind: "foreign_entity", name: "N" }]);
    expect(r.filing_document_url).toBe("https://lda.senate.gov/filings/public/filing/zz/print/");
  });
});
