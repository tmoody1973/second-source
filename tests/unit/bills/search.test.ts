import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type Db } from "@/lib/db/client";
import { exactKey, searchBillTitles, searchWords } from "@/lib/bills/search";
import { bills, billTitles } from "@/lib/db/schema";
import { seedBills } from "./seed";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
  await seedBills(db);
  // Two real bills from the acts-score run (2026-12-17), titles as Congress.gov holds them: S. 2228 carries "Chips" as typed;
  // H.R. 2617 matched "CHIPS" only because Postgres reads "chips" and "CHIP" as one word.
  await db.insert(bills).values([
    { congress: 118, type: "s", number: 2228, title: "Building Chips in America Act of 2023", lawNumber: "118-105", lawType: "Public Law" },
    { congress: 117, type: "hr", number: 2617, title: "Consolidated Appropriations Act, 2023", lawNumber: "117-328", lawType: "Public Law" },
  ]);
  await db.insert(billTitles).values([
    { congress: 118, type: "s", number: 2228, title: "Building Chips in America Act of 2023", titleType: "Display Title" },
    { congress: 117, type: "hr", number: 2617, title: "Consolidated Appropriations Act, 2023", titleType: "Display Title" },
    { congress: 117, type: "hr", number: 2617, title: "Health Extenders, Improving Access to Medicare, Medicaid, and CHIP, and Strengthening Public Health Act of 2022", titleType: "Short Title(s) as Enacted for portions of this bill" },
  ]);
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

// Job C (2026-12-17): "CHIPS Act" listed the Consolidated Appropriations Act, 2023 as "Every word you typed is in one of its
// titles", because a title of it says "CHIP". The line says what matched, and such a bill ranks below every title as typed.
describe("what a candidate's titles really hold", () => {
  it("a word matched only in another form says which form, and ranks below the titles that hold the word as typed", async () => {
    const r = await searchBillTitles(db, "CHIPS Act");
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    const at = (id: string) => r.bills.findIndex((b) => b.id === id);
    expect(r.bills[at("s2228-118")]).toMatchObject({ match: "all_words" });
    expect(r.bills[at("hr2617-117")]).toMatchObject({ match: "word_forms", forms: [{ typed: "chips", found: "CHIP" }], matchedTitle: expect.stringMatching(/CHIP, and Strengthening/) });
    expect(at("hr4346-117")).toBe(0);
    expect(at("s2228-118")).toBeLessThan(at("hr2617-117"));
  });

  it("every word as typed but split across titles is not 'in one of its titles'", async () => {
    const r = await searchBillTitles(db, "inflation better");
    expect(r.status === "ok" && r.bills.find((b) => b.id === "hr5376-117")).toMatchObject({ match: "spread" });
  });

  it("every word as typed in one title is all_words, and the title shown is that one", async () => {
    const r = await searchBillTitles(db, "build back better");
    expect(r.status === "ok" && r.bills[0]).toMatchObject({ id: "hr5376-117", matchedTitle: expect.stringMatching(/Build Back Better/i) });
  });
});
