import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getOwnContributionReports } from "@/lib/sources/lda";
import { resetHttpState } from "@/lib/sources/http";

// Real lda.gov answers recorded 2026-12-18: the company's own LD-203 reports (lobbyist_exclude=true) for 2025 and 2026.
const fx = (p: string) => readFileSync(`tests/fixtures/lda/${p}`, "utf8");
const json = (body: string, status = 200) => new Response(body, { status });
const byYear = (async (u: URL) => {
  const y = new URL(String(u)).searchParams.get("filing_year");
  return json(fx(`contributions-registrant-anthropic-${y}-own.json`));
}) as unknown as typeof fetch;

beforeEach(() => {
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
  resetHttpState();
});
afterEach(() => vi.unstubAllEnvs());

describe("getOwnContributionReports", () => {
  it("returns each of the company's own reports with the PAC names as typed", async () => {
    const r = await getOwnContributionReports(["Anthropic", "Anthropic, PBC"], [2025, 2026], { fetchImpl: byYear, sleepImpl: async () => {} });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.rows).toHaveLength(3);
    const withPac = r.rows.filter((x) => x.pacs.length > 0);
    expect(withPac.map((x) => x.pacs)).toEqual([["Anthropic PBC Political Action Committee (AnthroPAC)"]]);
    expect(withPac[0].url).toBe("https://lda.gov/filings/public/contribution/377e1f48-d989-43f0-9b9d-61c72a75d90d/print/");
  });

  it("drops a registrant whose name is not the company's, even when lda.gov's substring search returned it", async () => {
    const other = JSON.parse(fx("contributions-registrant-anthropic-2026-own.json"));
    other.results[0].registrant.name = "AQUIA GROUP ON BEHALF OF ANTHROPIC";
    other.results[0].pacs = ["Some Other PAC"];
    const r = await getOwnContributionReports(["Anthropic"], [2026], { fetchImpl: (async () => json(JSON.stringify(other))) as unknown as typeof fetch, sleepImpl: async () => {} });
    expect(r.status).toBe("none");
  });

  it("is could_not_check when a year cannot be read, never an empty list", async () => {
    const r = await getOwnContributionReports(["Anthropic"], [2026], { fetchImpl: (async () => json("{}", 403)) as unknown as typeof fetch, sleepImpl: async () => {} });
    expect(r.status).toBe("could_not_check");
  });
});
