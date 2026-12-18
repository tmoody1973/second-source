import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { exactKey, searchBillTitles, searchWords } from "@/lib/bills/search";
import { seedBills } from "./seed";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await seedBills(db);
}, 60_000);

const ids = (r: Awaited<ReturnType<typeof searchBillTitles>>) => (r.status === "ok" ? r.bills.map((b) => b.id) : []);

describe("searchWords and exactKey", () => {
  it("keeps the words that say which bill, never an operator", () => {
    expect(searchWords("show me who lobbied for the CHIPS acts")).toEqual(["chips"]);
    expect(searchWords("insulin prices")).toEqual(["insulin", "prices"]);
    expect(searchWords("x & y | !z")).toEqual([]);
  });
  it("reduces a name and a title to the same key", () => {
    expect(exactKey("CHIPS Act of 2022")).toBe("chips");
    expect(exactKey("chips acts")).toBe("chips");
    expect(exactKey("The Inflation Reduction Act of 2022")).toBe("inflation reduction");
    expect(exactKey("Legislative Branch Appropriations Act, 2022")).toBe("legislative branch appropriations");
  });
});

describe("searchBillTitles over real records of three Congresses", () => {
  it("finds the CHIPS and Science Act (117th H.R. 4346) by a short title only its portions carry, as an exact match, enacted", async () => {
    const r = await searchBillTitles(db, "chips acts");
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.bills[0]).toMatchObject({ id: "hr4346-117", label: "H.R. 4346", congress: 117, match: "exact", law: "Public Law 117-167", url: "https://www.congress.gov/bill/117th-congress/house-bill/4346" });
    expect(r.bills[0]?.latest).toEqual({ date: "2022-08-09", text: "Became Public Law No: 117-167." });
  });

  it("finds the Inflation Reduction Act by its popular title, and Build Back Better by an older title of the same bill", async () => {
    expect(ids(await searchBillTitles(db, "Inflation Reduction Act"))[0]).toBe("hr5376-117");
    const bbb = await searchBillTitles(db, "Build Back Better");
    expect(ids(bbb)[0]).toBe("hr5376-117");
    if (bbb.status === "ok") expect(bbb.bills[0]?.matchedTitle).toMatch(/Build Back Better/i);
  });

  it("finds a topic word in any title a bill carried: insulin lists 117th H.R. 6833, whose display title is now a funding act", async () => {
    const r = await searchBillTitles(db, "insulin");
    expect(r.status === "ok" && r.bills[0]).toMatchObject({ id: "hr6833-117", match: "all_words", matchedTitle: expect.stringMatching(/insulin/i) });
  });

  it("when one word is in no title at all, offers only near spellings, labelled near: insulin prices (no title here holds prices)", async () => {
    const r = await searchBillTitles(db, "insulin prices");
    expect(r.status === "ok" && r.bills.map((b) => [b.id, b.match])).toContainEqual(["hr6833-117", "near"]);
  });

  it("says no records found, with the words no title holds, and never a near guess for them", async () => {
    const r = await searchBillTitles(db, "free parking for unicorns");
    expect(r).toMatchObject({ status: "none", missing: expect.arrayContaining(["unicorns"]) });
  });

  it("offers a near spelling as near, never as a match", async () => {
    const r = await searchBillTitles(db, "Inflaton Reduction Act");
    expect(r.status).toBe("ok");
    if (r.status === "ok") expect(r.bills[0]).toMatchObject({ id: "hr5376-117", match: "near" });
  });

  it("shows bills Congress.gov lists as related side by side, never merged", async () => {
    const r = await searchBillTitles(db, "Protecting Americans from Foreign Adversary Controlled Applications Act");
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    const law = r.bills.find((b) => b.id === "hr815-118");
    const other = r.bills.find((b) => b.id === "hr7521-118");
    expect(law?.law).toBe("Public Law 118-50");
    expect(other?.law).toBeNull();
    expect(law?.related).toContain("hr7521-118");
    expect(other?.related).toContain("hr815-118");
    expect(r.bills.indexOf(law!)).toBeLessThan(r.bills.indexOf(other!)); // the enacted one first
  });

  it("keeps the same number in two Congresses apart: each candidate is one Congress's bill", async () => {
    const r = await searchBillTitles(db, "NO FAKES Act");
    expect(ids(r)).toContain("s1367-119");
    if (r.status === "ok") expect(r.bills.every((b) => b.id.endsWith(`-${b.congress}`))).toBe(true);
  });
});
