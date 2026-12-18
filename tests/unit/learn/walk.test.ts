// Task 32b: the five screens' facts built in code from an investigation's own checked filings. Each missing piece has its own
// honest version: no bill, no outside firm, no amount, one filer, no records, results cut short, a bill from another Congress.
import { describe, expect, it } from "vitest";
import type { LearnStory } from "@/lib/learn/types";
import { walkStory } from "@/lib/learn/walk";
import { BILL, base, PRINT, ROWS, row, THORN } from "./walk-fixtures";

/** Every sentence a screen shows, for the wording checks. */
const words = (s: LearnStory): string =>
  [s.heading, s.ask, s.noBill, s.empty, s.bill?.line, s.bill?.latestAction, ...(s.bill?.scope ?? []), s.count.how, s.count.shown, s.count.lead, s.thread?.sentence, s.thread?.caveat, s.thread?.box].filter(Boolean).join(" ");
const urls = (s: LearnStory): string[] => [s.count.source, ...s.featured.map((f) => f.url), s.inHouse?.url, s.hired?.url, s.thread?.url].filter((u): u is string => !!u);

const NO_SIDE = /lobbied (for|against)|\bsupport|\boppos|\binfluenc|\breward|\bfavou?r|in exchange|\bpush/i;

describe("a full investigation: a bill, a hired firm, an amount, several organizations", () => {
  const s = walkStory(base());
  it("follows the organization whose hired firm reported the most, in the Task 31 template", () => {
    expect(s.heading).toBe("S. 1367: NO FAKES Act of 2025");
    expect(s.thread?.firm).toBe("THORN RUN PARTNERS");
    expect(s.thread?.sentence).toBe("THORN RUN PARTNERS, a lobbying firm, reported that ASCAP paid it $110,000 for lobbying from July to September 2026.");
    expect(s.thread?.box).toBe("$110,000 paid to the firm, on the 1 form shown here");
    expect(s.thread?.boxOfficial).toBe("$110,000 income, on the 1 filing shown here");
    expect(s.thread?.caveat).toMatch(/not just S\. 1367/);
  });
  it("counts organizations by their filed ID and says so", () => {
    expect(s.count.names).toBe(3);
    expect(s.count.forms).toBe(3);
    expect(s.count.how).toMatch(/^3 organizations lobbied on S\. 1367, on 3 lobbying forms/);
    expect(s.count.shown).toBeNull();
  });
  it("has an in-house filer for contrast, and every name links to its own form", () => {
    expect(s.inHouse?.name).toBe("AMAZON.COM SERVICES LLC");
    for (const u of urls(s)) expect(u).toMatch(PRINT);
  });
  it("states the bill from its record and never a side", () => {
    expect(s.bill?.line).toBe('S. 1367 is a bill in the 119th Congress titled "NO FAKES Act of 2025". A proposed law. Not passed yet.');
    expect(s.bill?.latestAction).toBe("April 9, 2025: “Read twice and referred to the Committee on the Judiciary.”");
    expect(words(s)).not.toMatch(NO_SIDE);
  });
  it("is plain data", () => expect(JSON.parse(JSON.stringify(s))).toEqual(s));
});

describe("no bill on the map", () => {
  const s = walkStory(base({ bill: null }));
  it("follows the question's forms and says there is no bill", () => {
    expect(s.bill).toBeNull();
    expect(s.heading).toBe("Your question: “Who lobbied on the NO FAKES Act (S. 1367)?”");
    expect(s.noBill).toMatch(/No bill is on this map/);
    expect(s.ask).toBe("How many companies and groups do these forms name?");
    expect(s.thread?.caveat).toMatch(/every issue the form lists/);
    expect(words(s)).not.toMatch(/S\. 1367 is a bill/);
  });
});

describe("no outside firm: every form is filed in-house", () => {
  const s = walkStory(base({ rows: [ROWS[2]!, row({ n: 4, firm: [11, "META"], client: [12, "META"], usd: 2000000, self: true })] }));
  it("says the organization filed for itself and what it reported spending", () => {
    expect(s.thread?.firm).toBeNull();
    expect(s.thread?.client).toBe("AMAZON.COM SERVICES LLC");
    expect(s.thread?.sentence).toBe("AMAZON.COM SERVICES LLC reported spending $4,000,000 on its own lobbying from July to September 2026.");
    expect(s.thread?.under).toBe("spent on lobbying");
    expect(s.hired).toBeNull();
    expect(s.inHouse).toBeNull(); // the thread itself is the in-house example
  });
});

describe("no amount on the form", () => {
  const s = walkStory(base({ rows: [row({ n: 5, firm: THORN, client: [192569, "ASCAP"], usd: null })] }));
  it("shows no figure and says the form gives none", () => {
    expect(s.thread?.amount).toBeNull();
    expect(s.thread?.box).toBeNull();
    expect(s.thread?.under).toBe("on this form");
    expect(s.thread?.sentence).toBe("ASCAP is named on 1 lobbying form from July to September 2026, and none gives a dollar amount.");
    expect(s.thread?.caveat).toMatch(/less than \$5,000/);
  });
});

describe("a single filer", () => {
  const s = walkStory(base({ rows: [ROWS[0]!] }));
  it("counts one organization, in the singular, with guesses built from 1", () => {
    expect(s.count.names).toBe(1);
    expect(s.count.unit).toBe("organization");
    expect(s.featured).toEqual([]);
    expect(s.guesses.map((g) => g.value)).toEqual([1, 4, 15]);
    expect(s.inHouse).toBeNull();
  });
});

describe("no records at all", () => {
  it("says no records found, and draws nothing", () => {
    const s = walkStory(base({ rows: [] }));
    expect(s.empty).toBe("No records found. No lobbying form the app checked names S. 1367 in the 119th Congress, so there is nothing to walk through.");
    expect(s.thread).toBeNull();
    expect(s.featured).toEqual([]);
  });
  it("without a bill, and when the map holds only records that are not lobbying forms", () => {
    expect(walkStory(base({ rows: [], bill: null })).empty).toBe("No records found. The lobbying forms the app searched hold nothing for this question, so there is nothing to walk through.");
    expect(walkStory(base({ rows: [], bill: null, none: "not_lobbying" })).empty).toMatch(/^This map shows no lobbying forms/);
    expect(walkStory(base({ rows: [], none: "could_not_check" })).empty).toMatch(/^Could not check/);
  });
});

describe("results cut short", () => {
  it("says how many of how many", () => {
    expect(walkStory(base({ onRecord: 235 })).count.shown).toBe("These are 3 of the 235 forms on record that name S. 1367, so more organizations may have lobbied on it.");
    expect(walkStory(base({ searchCut: 41 })).count.shown).toBe("The search sent back only its first 41 forms, and there are more on record, so this is not every organization.");
    expect(walkStory(base({ leftOff: 2 })).count.shown).toBe("2 more boxes were left off the map.");
    expect(walkStory(base({ from: "map" })).count.shown).toBe("These are the forms drawn on this map. Other forms on record may name S. 1367 too.");
    expect(walkStory(base({ from: "map", onRecord: 3 })).count.shown).toBeNull();
  });
  // The CHIPS run (2026-12-17): lda.gov too busy to answer every page. The walkthrough says it read only part.
  it("lda.gov busy: says part was read and never gives a count as the whole; nothing read is could not check, not no records", () => {
    expect(walkStory(base({ busy: { read: 50, of: 69, searches: 1 } })).count.shown).toBe("lda.gov was busy partway through one search for S. 1367, so the app read 50 of its 69 results and the rest were not read. More organizations may have lobbied on it.");
    expect(walkStory(base({ busy: { read: 75, of: 130, searches: 2 } })).count.shown).toBe("lda.gov was busy partway through 2 searches for S. 1367, so the app read 75 of their 130 results and the rest were not read. More organizations may have lobbied on it.");
    expect(walkStory(base({ busy: {} })).count.shown).toBe("lda.gov was busy, so the app read only part of the search results for S. 1367 and the rest were not read. More organizations may have lobbied on it.");
    expect(walkStory(base({ rows: [], busy: {}, none: "could_not_check" })).empty).toMatch(/^Could not check\./);
  });
  it("lda.gov busy: says which part was read and the days the forms read were posted (Job C)", () => {
    const shown = walkStory(base({ busy: { read: 50, of: 69, searches: 1, numbers: "part", title: "none", posted: { from: "2025-10-20", to: "2026-10-20" } } })).count.shown;
    expect(shown).toMatch(/^lda\.gov was busy partway through one search for S\. 1367/);
    expect(shown).toMatch(/The searches for the bill's number were read in part; the search for its title was not read\. The app asked lda\.gov for the newest forms first; the forms read were posted from Oct 20, 2025 to Oct 20, 2026\./);
  });
  it("asks about the map when the forms are the map's", () => {
    expect(walkStory(base({ from: "map" })).ask).toBe("How many companies and groups on this map lobbied on it?");
  });
});

describe("a bill from another Congress", () => {
  const s = walkStory(base({ bill: { ...BILL, congress: 118, url: "https://www.congress.gov/bill/118th-congress/senate-bill/1367" } }));
  it("says which Congress, that the number starts over, and that it did not pass before that Congress ended", () => {
    expect(s.bill?.scope[0]).toBe("This is S. 1367 of the 118th Congress (2023 to 2024). Bill numbers start over every Congress, so S. 1367 in today's 119th Congress is a different bill.");
    expect(s.bill?.line).toMatch(/It did not pass before the 118th Congress ended\.$/);
  });
});

describe("a bill the app holds no Congress.gov record for", () => {
  const s = walkStory(base({ bill: { ...BILL, title: null, summary: null, latest: null, actions: null } }));
  it("names it by its number alone and says nothing about its status", () => {
    expect(s.heading).toBe("S. 1367 (119th Congress)");
    expect(s.bill?.line).toBe("S. 1367 is a bill in the 119th Congress.");
    expect(s.bill?.latestAction).toBeNull();
  });
});
