// Task 32a: the "New to this?" story on S. 1367. Every name, count and amount comes from lib/learn/no-fakes.json, and every
// fact carries the filing (or Congress.gov record) it came from.
import { describe, expect, it } from "vitest";
import data from "@/lib/learn/no-fakes.json";
import { noFakesStory, storyText, type LearnStory } from "@/lib/learn/story";
import { verdict } from "@/lib/learn/verdict";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PRINT = /^https:\/\/lda\.gov\/filings\/public\/filing\/([0-9a-f-]{36})\/print\/$/;
const CONGRESS = /^https:\/\/(api\.|www\.)?congress\.gov\//;
const uuids = new Set(data.names.flatMap((n) => n.reports.map((r) => r.uuid)));
const story: LearnStory = noFakesStory();

describe("the saved records behind the story", () => {
  it("every report has a filing uuid, a period and a filer, and an amount only with its kind", () => {
    for (const n of data.names) {
      expect(n.reports.length, n.name).toBeGreaterThan(0);
      for (const r of n.reports) {
        expect(r.uuid).toMatch(UUID);
        expect(r.period).toMatch(/^Q[1-4] 20(25|26)$/);
        expect(r.filer.length).toBeGreaterThan(0);
        expect(r.amount === null).toBe(r.kind === null);
      }
    }
    expect(uuids.size).toBe(data.names.reduce((a, n) => a + n.reports.length, 0)); // no report is counted under two names
  });

  it("the thread's filing is one of the reports, under the thread's client, with the same amount", () => {
    expect(data.thread.uuid).toMatch(UUID);
    const r = data.names.find((n) => n.name === data.thread.client)?.reports.find((x) => x.uuid === data.thread.uuid);
    expect(r).toMatchObject({ filer: data.thread.firm, amount: data.thread.amount, kind: "income", period: data.thread.period });
    expect(data.thread.client).toContain(`(${data.thread.short})`); // the short name is the filed name's own abbreviation
    expect(data.thread.activity).toMatch(/S\.1367/);
  });

  it("the bill facts come from Congress.gov", () => {
    for (const u of [data.bill.source, data.bill.summarySource, data.bill.url, ...data.bill.namesakes.map((b) => b.source)]) expect(u).toMatch(CONGRESS);
  });
});

describe("the story, written by code from those records", () => {
  it("the bill's status is as of the day its records were read, and says that day (review I4)", () => {
    expect(story.bill!.checked).toBe("December 17, 2026");
    expect(story.bill!.line).toMatch(/A proposed law\. Not passed yet\.$/); // read on 2026-12-17, before the 119th Congress ended
  });

  it("is plain data, so a server page can hand it to the browser", () => {
    expect(JSON.parse(JSON.stringify(story))).toEqual(story);
  });

  it("every fact on a screen links to the filing or record it came from", () => {
    const sources = [story.count.source, ...story.featured.map((f) => f.url), story.thread!.url, story.inHouse!.url];
    for (const u of sources) {
      const m = PRINT.exec(u);
      expect(m, u).not.toBeNull();
      expect(uuids.has(m![1]!), u).toBe(true);
    }
    expect(story.bill!.url).toMatch(CONGRESS);
  });

  it("counts the names on the forms and says that is how it counts (product rule 3)", () => {
    expect(story.count.names).toBe(data.names.length);
    expect(story.count.names).toBe(58);
    expect(story.count.forms).toBe(277);
    expect(story.count.months).toBe("from January 2025 to September 2026");
    expect(story.count.how).toMatch(/name/);
    expect(story.count.how).toMatch(/two names counts twice/);
  });

  it("the money sentence is the firm's report, in the Task 31 template", () => {
    expect(story.thread!.sentence).toBe("THORN RUN PARTNERS, a lobbying firm, reported that ASCAP paid it $110,000 for lobbying from July to September 2026.");
    expect(story.thread!.amount).toBe("$110,000");
    expect(story.thread!.box).toBe("$110,000 paid to the firm, on the 1 form shown here");
    expect(story.thread!.caveat).toMatch(/all the lobbying THORN RUN PARTNERS did for ASCAP/);
    expect(story.thread!.caveat).toMatch(/not just S\. 1367/);
  });

  it("the in-house example filed for itself", () => {
    const r = data.names.find((n) => n.name === story.inHouse!.name)!.reports;
    expect(r.every((x) => x.filer === story.inHouse!.name && x.kind !== "income")).toBe(true);
  });

  it("names who was contacted in plain case, from the form", () => {
    expect(story.unknowns.contacted).toBe("the House of Representatives and the Senate");
  });

  it("never states a side, a motive or an effect (product rule 4)", () => {
    const text = storyText(story).join(" ");
    expect(text).not.toMatch(/lobbied (for|against)|\bsupport|\boppos|\binfluenc|\breward|\bfavou?r|in exchange|\bpush/i);
    expect(text).not.toMatch(/reported paying/i); // the firm is the filer
  });

  it("the guesses are three, and the closest one says so", () => {
    expect(story.guesses.map((g) => g.label)).toEqual(["About 5", "About 20", "About 60"]);
    expect(verdict(story, 60)).toBe("You guessed about 60. Close: the forms name 58.");
    expect(verdict(story, 5)).toBe("You guessed about 5. The forms name 58.");
    expect(verdict(story, null)).toBe("The forms name 58.");
  });
});
