// The member card's props: each sponsor and co-sponsor of the bill, joined to the congress-legislators snapshot on bioguide
// id only. Real S. 1367 record (tests/fixtures/congress) and the bundled snapshot (lib/member/roster.json).
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { memberProfiles } from "@/lib/member/card";
import { rosterEntry, type Roster } from "@/lib/member/roster";
import { memberProfile } from "@/lib/openui/member-schema";
import { getBill, type CongressBill } from "@/lib/sources/congress";

const route = (rec: Record<string, unknown>) => async (u: URL | RequestInfo) => {
  const p = new URL(String(u)).pathname;
  const part = p.endsWith("/actions") ? rec.actions : p.endsWith("/cosponsors") ? rec.cosponsors : p.endsWith("/committees") ? rec.committees : p.endsWith("/summaries") ? rec.summaries : p.endsWith("/titles") ? { titles: [], pagination: { count: 0 } } : rec.bill;
  return new Response(JSON.stringify(part));
};
async function s1367(): Promise<CongressBill> {
  vi.stubEnv("CONGRESS_API_KEY", "test-key-not-real");
  const r = await getBill({ congress: 119, type: "s", number: 1367 }, { fetchImpl: route(JSON.parse(readFileSync("tests/fixtures/congress/s1367-119.json", "utf8"))) as typeof fetch });
  vi.unstubAllEnvs();
  if (r.status !== "ok") throw new Error("expected ok");
  return r.rows[0] as CongressBill;
}

describe("memberProfiles", () => {
  it("writes the sponsor first, then every co-sponsor, each valid against the schema", async () => {
    const b = await s1367();
    const ps = memberProfiles(b, rosterEntry);
    expect(ps).toHaveLength(1 + b.cosponsors.length);
    expect(ps[0]).toMatchObject({ bioguideId: "C001088", name: "Sen. Christopher A. Coons", lastName: "Coons", party: "D", state: "DE", chamber: "Senate" });
    expect(ps[0]!.role).toEqual({ kind: "sponsor", date: "2025-04-09" });
    expect(ps[0]!.bill).toEqual({ label: "S. 1367", congress: 119, node: "bill:s1367-119" });
    for (const p of ps) expect(memberProfile.safeParse(p).success).toBe(true);
    expect(ps.slice(1).every((p) => p.role.kind === "cosponsor")).toBe(true);
  });

  it("says which of the member's committees the bill was referred to, and on what day, from the bill record", async () => {
    const coons = memberProfiles(await s1367(), rosterEntry)[0]!;
    const ju = coons.roster!.committees.find((c) => c.code === "SSJU")!;
    expect(ju).toMatchObject({ name: "Senate Committee on the Judiciary", referred: "2025-04-09" });
    expect(coons.roster!.committees[0]!.code).toBe("SSJU"); // a committee the bill went to comes first
    expect(ju.subcommittees.map((s) => s.code)).toContain("SSJU22");
    expect(coons.roster!.committees.filter((c) => c.referred)).toHaveLength(1);
    const ap = coons.roster!.committees.find((c) => c.code === "SSAP")!;
    expect(ap.subcommittees.find((s) => s.code === "SSAP02")!.title).toBe("Ranking Member");
  });

  it("links the official website and accounts the snapshot holds, built from the handles", async () => {
    const coons = memberProfiles(await s1367(), rosterEntry)[0]!;
    expect(coons.roster!.website).toBe("https://www.coons.senate.gov");
    const x = coons.roster!.accounts.find((a) => a.service === "x")!;
    expect(x).toEqual({ service: "x", handle: "ChrisCoons", url: "https://x.com/ChrisCoons" });
    expect(coons.roster!.accounts.find((a) => a.service === "youtube")!.url).toBe("https://www.youtube.com/channel/UC2lOVbsddn1HIkcDnmCw6tA");
  });

  it("joins on bioguide id only: a member the snapshot lacks gets no roster, even with a known name", async () => {
    const b = await s1367();
    const none: Roster = () => null;
    const ps = memberProfiles(b, none);
    expect(ps.every((p) => p.roster === undefined)).toBe(true);
    expect(ps[0]!.chamber).toBe("Senate"); // from the record's own "Sen." prefix
  });

  it("carries a co-sponsor's signing day, original flag and withdrawal from the record", async () => {
    const b = await s1367();
    const first = b.cosponsors[0]!;
    const p = memberProfiles(b, rosterEntry).find((x) => x.bioguideId === first.bioguideId)!;
    expect(p.role).toEqual({ kind: "cosponsor", date: first.sponsorshipDate, ...(first.isOriginalCosponsor !== undefined ? { original: first.isOriginalCosponsor } : {}) });
  });

  it("drops an account handle that would not make a safe link", () => {
    const b = { congress: 119, type: "s", number: "1", title: "T", sponsors: [{ bioguideId: "A000001", fullName: "Sen. Ann Able [D-XX]", party: "D", state: "XX" }], cosponsors: [], committees: [], actions: [], latestAction: null } as unknown as CongressBill;
    const p = memberProfiles(b, () => ({ chamber: "sen", social: { twitter: "bad handle/../x", bluesky: "ok.bsky.social" }, committees: [] }))[0]!;
    expect(p.roster!.accounts.map((a) => a.service)).toEqual(["bluesky"]);
  });

  it("the chamber is the record's, as of the bill's Congress; the roster's chamber shows only as 'now' (review I6)", () => {
    const r = JSON.parse(readFileSync("tests/fixtures/congress/hr7676-118.json", "utf8"));
    const x = r.bill.bill;
    const b = { congress: 118, type: "HR", number: "7676", title: x.title, introducedDate: x.introducedDate, sponsors: x.sponsors, cosponsors: [], committees: [], actions: [], latestAction: null } as unknown as CongressBill;
    const p = memberProfiles(b, rosterEntry)[0]!;
    expect(p).toMatchObject({ bioguideId: "S001150", name: "Rep. Adam B. Schiff", chamber: "House", chamberNow: "Senate", district: 28 });
    expect(memberProfile.safeParse(p).success).toBe(true);
  });

  it("a member in the same chamber now carries no 'now'", async () => {
    const ps = memberProfiles(await s1367(), rosterEntry);
    expect(ps[0]).toMatchObject({ chamber: "Senate" });
    expect(ps[0]!.chamberNow).toBeUndefined();
  });
});
