// The meaning half of named-act search (decision 052), on real bill records and real recorded vectors
// (tests/fixtures/bills/embeddings.json): no network.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import type { Embedder } from "@/lib/bills/embed";
import { MEANING_FLOOR, searchBillTitles, type BillSearch } from "@/lib/bills/search";
import { billEmbeddings, bills, billTitles } from "@/lib/db/schema";
import { parseBillId } from "@/lib/sources/lda";
import { seedBills } from "./seed";

const fx = JSON.parse(readFileSync("tests/fixtures/bills/embeddings.json", "utf8")) as { queries: Record<string, number[]>; bills: Record<string, number[]> };
/** The recorded vector for a phrase, as AI Gateway returned it; an unrecorded phrase fails the test loudly. */
const recorded: Embedder = async (t) => {
  const vector = fx.queries[t];
  if (!vector) throw new Error(`no recorded vector for "${t}"`);
  return { vector, costUsd: 0.00000008 };
};
const failing: Embedder = async () => {
  throw new Error("AI Gateway embedding failed (refused 402)");
};

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await seedBills(db);
  await db.insert(bills).values([
    { congress: 118, type: "s", number: 2228, title: "Building Chips in America Act of 2023", lawNumber: "118-105", lawType: "Public Law" },
    { congress: 117, type: "hr", number: 2617, title: "Consolidated Appropriations Act, 2023", lawNumber: "117-328", lawType: "Public Law" },
  ]);
  await db.insert(billTitles).values([
    { congress: 118, type: "s", number: 2228, title: "Building Chips in America Act of 2023", titleType: "Display Title" },
    { congress: 117, type: "hr", number: 2617, title: "Consolidated Appropriations Act, 2023", titleType: "Display Title" },
  ]);
  await db.insert(billEmbeddings).values(
    Object.entries(fx.bills).map(([id, embedding]) => ({ ...parseBillId(id)!, embedding, textHash: `fixture-${id}`, model: "openai/text-embedding-3-small@512" })),
  );
}, 60_000);

const ids = (r: BillSearch) => (r.status === "ok" ? r.bills.map((b) => b.id) : []);

describe("searchBillTitles with an embedder", () => {
  it("finds a bill no title word matches, by meaning, and says so: 'TikTok ban' offers H.R. 7521 (118th)", async () => {
    const words = await searchBillTitles(db, "TikTok ban");
    // No title here holds "ban", so the words alone offer it only as a near spelling.
    expect(words.status === "ok" && words.bills.map((x) => [x.id, x.match])).toEqual([["hr7521-118", "near"]]);
    const r = await searchBillTitles(db, "TikTok ban", { embed: recorded });
    expect(r).toMatchObject({ status: "ok", meaning: "checked" });
    expect(r.status === "ok" && r.bills[0]).toMatchObject({ id: "hr7521-118", match: "meaning", matchedTitle: null, law: null });
  });

  it("offers nothing below the floor: 'free parking for unicorns' is still no records found, and the meaning search ran", async () => {
    const r = await searchBillTitles(db, "free parking for unicorns", { embed: recorded });
    expect(r).toMatchObject({ status: "none", meaning: "checked", missing: expect.arrayContaining(["unicorns"]) });
  });

  it("'AI voice cloning' finds no NO FAKES bill by these titles' meaning (0.29, below the floor) and invents none", async () => {
    expect(MEANING_FLOOR).toBeGreaterThan(0.29);
    const r = await searchBillTitles(db, "AI voice cloning", { embed: recorded });
    expect(r.status === "ok" ? r.bills.filter((b) => b.match === "meaning") : []).toEqual([]);
  });

  it("keeps the exact title match first: 'chips acts' still leads with H.R. 4346 (117th), and the meaning list only adds", async () => {
    const r = await searchBillTitles(db, "chips acts", { embed: recorded });
    expect(r.status === "ok" && r.bills[0]).toMatchObject({ id: "hr4346-117", match: "exact" });
    expect(ids(r)).toContain("s2228-118");
  });

  it("falls back to the word search alone when the embedding call fails, and says the meaning search did not answer", async () => {
    for (const phrase of ["TikTok ban", "chips acts", "free parking for unicorns"]) {
      const words = await searchBillTitles(db, phrase);
      const r = await searchBillTitles(db, phrase, { embed: failing });
      expect(r).toEqual({ ...words, meaning: "unavailable" });
    }
  });

  it("calls the embedder once per search, with the phrase as typed", async () => {
    const embed = vi.fn(recorded);
    await searchBillTitles(db, "TikTok ban", { embed });
    expect(embed).toHaveBeenCalledTimes(1);
    expect(embed).toHaveBeenCalledWith("TikTok ban");
  });

  it("returns only bills that are rows of the bills table", async () => {
    for (const phrase of Object.keys(fx.queries)) {
      const r = await searchBillTitles(db, phrase, { embed: recorded });
      for (const id of ids(r)) {
        const b = parseBillId(id)!;
        const rows = await db.select({ n: bills.number }).from(bills).where(and(eq(bills.congress, b.congress), eq(bills.type, b.type), eq(bills.number, b.number)));
        expect(rows, `${phrase}: ${id}`).toHaveLength(1);
      }
    }
  });

  it("a bill dropped from the bills table takes its vector with it, so meaning can never offer it", async () => {
    const other = await createTestDb();
    await seedBills(other);
    await other.insert(billEmbeddings).values({ congress: 118, type: "hr", number: 7521, embedding: fx.bills["hr7521-118"]!, textHash: "x", model: "m" });
    await other.delete(bills).where(and(eq(bills.congress, 118), eq(bills.type, "hr"), eq(bills.number, 7521)));
    expect(await other.select().from(billEmbeddings)).toEqual([]);
    expect(ids(await searchBillTitles(other, "TikTok ban", { embed: recorded }))).not.toContain("hr7521-118");
  }, 60_000);
});
