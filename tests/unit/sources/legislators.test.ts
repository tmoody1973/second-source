import { describe, expect, it } from "vitest";
import { byBioguide, byLis, load, memberMoneyStatus } from "@/lib/sources/legislators";

describe("legislators", () => {
  it("load() reads the bundled file once", async () => {
    const a = await load();
    expect(a.all.length).toBeGreaterThan(500);
    expect(await load()).toBe(a);
  });

  it("Darline Graham is appointed, has no FEC ids, and shows no campaign records, not $0", async () => {
    await load();
    const g = byBioguide("G000608");
    expect(g).toMatchObject({ lis: "S441", state: "SC", chamber: "sen", party: "Republican", appointed: true });
    expect(g?.fec).toEqual([]);
    expect(g?.phone).toBe("202-224-5972");
    expect(g && memberMoneyStatus(g)).toBe("appointed_no_campaign_records");
    expect(byLis("S441")?.bioguide).toBe("G000608");
  });

  it("a member with FEC candidate ids has campaign records", async () => {
    await load();
    const c = byBioguide("C000127");
    expect(c?.fec).toEqual(expect.arrayContaining(["S8WA00194"]));
    expect(c?.appointed).toBe(false);
    expect(c && memberMoneyStatus(c)).toBe("has_campaign_records");
  });

  it("unknown ids return null", async () => {
    await load();
    expect(byLis("S000")).toBeNull();
    expect(byBioguide("X000000")).toBeNull();
  });

  it("empty fec without an appointment is not labelled appointed", async () => {
    const g = byBioguide("G000608");
    if (!g) throw new Error("fixture");
    expect(memberMoneyStatus({ ...g, appointed: false })).toBe("no_campaign_records");
    expect(memberMoneyStatus({ ...g, appointed: true, fec: ["S0XX00000"] })).toBe("has_campaign_records");
  });
});
