import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { distinctTitles, documentSplitter, parseBillStatus } from "../../../scripts/bills/parse-billstatus.mjs";

const fixture = (f: string) => readFileSync(`tests/fixtures/billstatus/${f}`, "utf8");

type Parsed = { bill: Record<string, unknown> & { related: { congress: number; type: string; number: number; relationships: string[] }[] }; titles: { title: string; titleType: string; isPopular: boolean }[] };

describe("parseBillStatus (real GovInfo BILLSTATUS records, trimmed)", () => {
  it("reads H.R. 4346 of the 117th: the CHIPS and Science Act, its law, sponsor and every title once", () => {
    const r = parseBillStatus(fixture("BILLSTATUS-117hr4346-trimmed.xml")) as Parsed;
    expect(r.bill).toMatchObject({
      congress: 117,
      type: "hr",
      number: 4346,
      title: "Chips and Science Act",
      policyArea: "Science, Technology, Communications",
      latestActionDate: "2022-08-09",
      latestActionText: "Became Public Law No: 117-167.",
      lawNumber: "117-167",
      lawType: "Public Law",
      sponsor: "Rep. Ryan, Tim [D-OH-13]",
    });
    const titles = r.titles.map((t) => t.title);
    expect(titles).toContain("CHIPS Act of 2022");
    expect(titles).toContain("Supreme Court Security Funding Act of 2022");
    expect(titles).toContain("Legislative Branch Appropriations Act, 2022");
    // "Chips and Science Act" is the display, override display and popular title: one row, popular.
    expect(r.titles.filter((t) => t.title === "Chips and Science Act")).toEqual([{ title: "Chips and Science Act", titleType: "Popular Titles", isPopular: true }]);
    expect(new Set(titles.map((t) => t.toLowerCase())).size).toBe(titles.length);
    expect(r.bill.subjects).toContain("Appropriations");
  });

  it("keeps related bills as Congress.gov records them, without the bill itself", () => {
    const r = parseBillStatus(fixture("BILLSTATUS-118hr815-trimmed.xml")) as Parsed;
    expect(r.bill).toMatchObject({ congress: 118, type: "hr", number: 815, lawNumber: "118-50" });
    expect(r.bill.related).toContainEqual({ congress: 118, type: "hr", number: 7521, relationships: ["Related bill"] });
    expect(r.bill.related.some((x) => x.type === "hr" && x.number === 815)).toBe(false);
    expect(r.titles.map((t) => t.title)).toContain("Protecting Americans from Foreign Adversary Controlled Applications Act");
  });

  it("reads the older schema a few records still use (billNumber, billType: 117th H.R. 9, reserved for the Speaker)", () => {
    const old = '<?xml version="1.0"?><billStatus><bill><billNumber>9</billNumber><billType>HR</billType><congress>117</congress><title>Reserved for the Speaker.</title></bill></billStatus>';
    expect((parseBillStatus(old) as Parsed).bill).toMatchObject({ congress: 117, type: "hr", number: 9, title: "Reserved for the Speaker." });
  });

  it("returns null for a document that is not a bill of a known type", () => {
    expect(parseBillStatus("<?xml version=\"1.0\"?><billStatus><bill><type>XX</type><number>1</number><congress>117</congress><title>x</title></bill></billStatus>")).toBeNull();
  });
});

describe("distinctTitles", () => {
  it("keeps one row per title, ignoring case and spacing, the best type, popular if any copy is", () => {
    expect(
      distinctTitles([
        { titleType: "Short Title(s) as Introduced", title: "Example  Act" },
        { titleType: "Popular Titles", title: "example act" },
        { titleType: "Official Title as Introduced", title: "To do a thing." },
      ]),
    ).toEqual([
      { title: "example act", titleType: "Popular Titles", isPopular: true },
      { title: "To do a thing.", titleType: "Official Title as Introduced", isPopular: false },
    ]);
  });
});

describe("documentSplitter", () => {
  it("splits files unzip -p wrote back to back, whatever the chunk edges", () => {
    const docs: string[] = [];
    const s = documentSplitter((d: string) => docs.push(d));
    const all = '<?xml version="1.0"?><a/>\n<?xml version="1.0"?><b/>\n<?xml version="1.0"?><c/>';
    for (let i = 0; i < all.length; i += 7) s.push(all.slice(i, i + 7));
    s.end();
    expect(docs.map((d) => d.trim())).toEqual(['<?xml version="1.0"?><a/>', '<?xml version="1.0"?><b/>', '<?xml version="1.0"?><c/>']);
  });
});
