// Task 32c: candidate bills for a typed topic come from GovInfo's search of the BILLS collection (Congress.gov's API has no
// keyword search; decision 031). Title matches first, then full-text matches, one entry per bill whatever its versions.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { searchBills, topicWords } from "@/lib/sources/govinfo";

beforeEach(() => vi.stubEnv("CONGRESS_API_KEY", "test-key-not-real"));
afterEach(() => vi.unstubAllEnvs());

type Sent = { url: string; body: { query: string; pageSize: number } };
function fake(byQuery: (q: string) => { results: { packageId: string; title: string }[] } | number) {
  const sent: Sent[] = [];
  const fetchImpl = (async (u: URL | RequestInfo, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Sent["body"];
    sent.push({ url: String(u), body });
    const r = byQuery(body.query);
    return typeof r === "number" ? new Response("{}", { status: r }) : new Response(JSON.stringify({ count: r.results.length, ...r }));
  }) as typeof fetch;
  return { sent, fetchImpl };
}

describe("topicWords", () => {
  it("keeps the words that carry the topic, and nothing a search engine reads as an operator", () => {
    expect(topicWords("insulin prices")).toEqual(["insulin", "prices"]);
    expect(topicWords("Who lobbied on AI voice cloning?")).toEqual(["ai", "voice", "cloning"]);
    expect(topicWords('title:(drug) OR "price" AND -cap* NOT')).toEqual(["title", "drug", "price", "cap"]);
    expect(topicWords("the of and")).toEqual([]);
  });
});

describe("searchBills", () => {
  it("searches titles in one Congress, then the text, and keeps one entry per bill", async () => {
    const { sent, fetchImpl } = fake((q) =>
      q.includes("title:")
        ? { results: [{ packageId: "BILLS-119hr10227ih", title: "Improving Needed Safeguards for Users of Lifesaving Insulin Now Act of 2026" }, { packageId: "BILLS-119s4189rs", title: "x" }, { packageId: "BILLS-119s4189is", title: "x" }] }
        : { results: [{ packageId: "BILLS-119s4189is", title: "x" }, { packageId: "BILLS-119hr2152ih", title: "y" }] },
    );
    const r = await searchBills(["insulin", "prices"], 119, { fetchImpl });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.rows).toEqual([
      { congress: 119, type: "hr", number: 10227, matched: "title" },
      { congress: 119, type: "s", number: 4189, matched: "title" },
      { congress: 119, type: "hr", number: 2152, matched: "text" },
    ]);
    expect(sent.map((s) => s.body.query)).toEqual([
      "collection:BILLS AND congress:119 AND title:(insulin AND prices)",
      "collection:BILLS AND congress:119 AND (insulin AND prices)",
    ]);
    expect(sent[0]!.url).toContain("api_key=");
  });

  it("no match anywhere is none; a source that does not answer is could_not_check; no key is could_not_check", async () => {
    expect((await searchBills(["zzzz"], 119, { fetchImpl: fake(() => ({ results: [] })).fetchImpl })).status).toBe("none");
    expect(await searchBills(["insulin"], 119, { fetchImpl: fake(() => 503).fetchImpl, sleepImpl: async () => {} })).toMatchObject({ status: "could_not_check", source: "govinfo" });
    vi.stubEnv("CONGRESS_API_KEY", "");
    expect(await searchBills(["insulin"], 119, { fetchImpl: fake(() => ({ results: [] })).fetchImpl })).toMatchObject({ status: "could_not_check", source: "govinfo" });
  });

  it("drops package ids that are not a bill of that Congress, and stops at eight bills", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ packageId: `BILLS-119hr${i + 1}ih`, title: "t" }));
    const { fetchImpl } = fake((q) => (q.includes("title:") ? { results: [{ packageId: "BILLS-118hr5ih", title: "old" }, { packageId: "CREC-2026", title: "no" }, ...many] } : { results: [] }));
    const r = await searchBills(["a"], 119, { fetchImpl });
    expect(r.status === "ok" && r.rows.map((b) => b.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
