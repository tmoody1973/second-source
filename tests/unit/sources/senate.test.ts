import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getVote, parseVote } from "@/lib/sources/senate";
import { byLis, load } from "@/lib/sources/legislators";

const xml = readFileSync("tests/fixtures/senate/vote_119_2_00306.xml", "utf8");

describe("parseVote", () => {
  const v = parseVote(xml);
  it("reads the vote header and counts", () => {
    expect(v).toMatchObject({ congress: 119, session: 2, voteNumber: 306, yeas: 51, nays: 41 });
    expect(v.question).toBe("On the Cloture Motion");
  });
  it("has 100 members, each with a LIS id and a position", () => {
    expect(v.members).toHaveLength(100);
    expect(new Set(v.members.map((m) => m.lisId)).size).toBe(100);
    expect(new Set(v.members.map((m) => m.position))).toEqual(new Set(["Yea", "Nay", "Not Voting"]));
  });
  it("every member resolves through byLis to exactly one bioguide id", async () => {
    await load();
    for (const m of v.members) {
      const l = byLis(m.lisId);
      expect(l, m.lisId).not.toBeNull();
      expect(l?.bioguide).toMatch(/^[A-Z]\d{6}$/);
    }
    expect(new Set(v.members.map((m) => byLis(m.lisId)?.bioguide)).size).toBe(100);
  });
});

describe("parseVote required tags", () => {
  it("throws when <count> or the vote number is missing, and getVote reads that as could not check", async () => {
    const noCount = xml.replace(/<count>[\s\S]*?<\/count>/, "");
    expect(() => parseVote(noCount)).toThrow();
    expect(() => parseVote(xml.replace(/<vote_number>[^<]*<\/vote_number>/, ""))).toThrow();
    const r = await getVote(119, 2, 306, { fetchImpl: async () => new Response(noCount) });
    expect(r).toMatchObject({ status: "could_not_check", source: "senate", reason: "server_error" });
  });
});

describe("getVote", () => {
  it("fetches the roll-call URL with a browser user agent", async () => {
    let url = "";
    let ua = "";
    const f = async (u: URL | RequestInfo, init?: RequestInit) => {
      url = String(u);
      ua = String((init?.headers as Record<string, string>)["User-Agent"]);
      return new Response(xml);
    };
    const r = await getVote(119, 2, 306, { fetchImpl: f as typeof fetch });
    expect(url).toBe("https://www.senate.gov/legislative/LIS/roll_call_votes/vote1192/vote_119_2_00306.xml");
    expect(ua).toMatch(/Mozilla/);
    expect(r.status).toBe("ok");
  });
  it("a 404 is none; a 403 or 500 is could not check", async () => {
    expect((await getVote(119, 2, 9999, { fetchImpl: async () => new Response("", { status: 404 }) })).status).toBe("none");
    expect(await getVote(119, 2, 1, { fetchImpl: async () => new Response("", { status: 403 }) })).toMatchObject({ status: "could_not_check", source: "senate", reason: "bad_request" });
    expect(await getVote(119, 2, 1, { fetchImpl: async () => new Response("", { status: 500 }) })).toMatchObject({ status: "could_not_check", reason: "server_error" });
  });
  it("a 200 that is not a roll-call document is could not check, never none", async () => {
    const r = await getVote(119, 2, 1, { fetchImpl: async () => new Response("<html>blocked</html>") });
    expect(r).toMatchObject({ status: "could_not_check", source: "senate", reason: "server_error" });
  });
  it("rejects non-integer arguments before any request", async () => {
    await expect(getVote(119, 2, 1.5)).rejects.toThrow(RangeError);
  });
});
