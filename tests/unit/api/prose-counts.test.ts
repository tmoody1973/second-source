// The owner's ruling (streaming wave, 2026-12-17): a first answer's TextBlocks never state a count or a dollar figure the
// model wrote. Live case: the model wrote "114 filings ... the 40 newest" while the bill's bars counted 235. A sentence that
// carries such a number is taken out, and the server's own coverage line, built from what the searches really returned, is
// said instead. Bill numbers, years, Congresses, quarters and dates are not counts and stay.
import { describe, expect, it } from "vitest";
import { coverageLine, onceScrubber, scrubProseCounts } from "@/lib/ask/prose-counts";

const block = (text: string) => `overview = TextBlock(${JSON.stringify(text)})\n`;
const textOf = (statement: string | null) => (statement === null ? null : (JSON.parse(/TextBlock\((".*")\)/.exec(statement)?.[1] ?? '""') as string));

describe("the server's coverage line", () => {
  it("says what the search returned and what the hunts ran on, in both wordings", () => {
    expect(coverageLine({ filings: 41, truncated: false, hunted: 40 }, false)).toBe("What the app read: 41 filings from the Senate LDA search; the lead hunts ran on 40 of them.");
    expect(coverageLine({ filings: 41, truncated: false, hunted: 40 }, true)).toBe("What the app read: 41 government forms from the lobbying search; 40 of them were checked for possible leads.");
    // Rules review I1: lda.gov busy with nothing read still says so; an empty line would let "no filings" stand as the record.
    expect(coverageLine({ filings: 0, truncated: true, busy: true, hunted: null }, false)).toBe("What the app read: no filings; lda.gov was busy, so the Senate LDA search could not check.");
    expect(coverageLine({ filings: 0, truncated: false, hunted: null }, false)).toBe("");
  });
  it("a cut search says it returned its first ones; no search says nothing", () => {
    expect(coverageLine({ filings: 40, truncated: true, hunted: null }, false)).toBe("What the app read: the first 40 filings the Senate LDA search returned.");
    expect(coverageLine({ filings: 0, truncated: false, hunted: null }, false)).toBe("");
  });
});

// The CHIPS run (2026-12-17): lda.gov too busy to answer every page. The line says what was read and that it is not all.
describe("the coverage line when lda.gov was busy", () => {
  it("says the forms read are not all there are, in both wordings", () => {
    expect(coverageLine({ filings: 120, truncated: true, busy: true, hunted: null }, false)).toBe("What the app read: 120 filings from the Senate LDA search before lda.gov was busy; the rest were not read, so this is not the full count.");
    expect(coverageLine({ filings: 120, truncated: true, busy: true, hunted: 40 }, true)).toBe("What the app read: 120 government forms from the lobbying search before lda.gov was busy; the rest were not read, so this is not the full count. 40 of them were checked for possible leads.");
  });
});

describe("the coverage line says the days the filings read were posted (Job C)", () => {
  it("in both wordings, from the records", () => {
    expect(coverageLine({ filings: 40, truncated: true, busy: true, hunted: null, posted: { from: "2022-10-20", to: "2024-05-24" } }, false)).toBe("What the app read: 40 filings from the Senate LDA search before lda.gov was busy; the rest were not read, so this is not the full count. Newest filings requested first; the filings read were posted 2022-10-20 to 2024-05-24.");
    expect(coverageLine({ filings: 40, truncated: true, busy: true, hunted: null, posted: { from: "2022-10-20", to: "2024-05-24" } }, true)).toMatch(/the forms read were posted from Oct 20, 2022 to May 24, 2024\.$/);
  });
});

describe("a first answer's TextBlock", () => {
  const line = coverageLine({ filings: 41, truncated: false, hunted: 40 }, false);

  it("the live case: \"114 filings\" and \"the 40 newest\" go, the server's line takes their place", () => {
    const out = scrubProseCounts(block("The search found 114 filings that name the NO FAKES Act (S. 1367) in the 119th Congress. The 40 newest were checked. Most name the bill in second-quarter 2025 reports."), line);
    expect(textOf(out)).toBe(`Most name the bill in second-quarter 2025 reports. ${line}`);
  });

  it("dollar figures go, however they are written", () => {
    for (const t of ["Amazon reported $4,490,000 on its own lobbying.", "Amazon reported $4.49M.", "Amazon reported 4.5 million dollars.", "13 co-sponsors signed on."]) {
      expect(textOf(scrubProseCounts(block(`${t} The filings name S. 1367.`), line))).toBe(`The filings name S. 1367. ${line}`);
    }
  });

  it("bill numbers, years, Congresses, quarters and dates are not counts: the block passes as written", () => {
    const t = "Filings posted on Apr 9, 2025 and 2026-01-20 name S. 1367 and H.R. 2794 in the 119th Congress, Q2 2025.";
    expect(scrubProseCounts(block(t), line)).toBe(block(t));
  });

  it("a block left with nothing keeps only the server's line; with no line either, it is not sent", () => {
    expect(textOf(scrubProseCounts(block("114 filings were found."), line))).toBe(line);
    expect(scrubProseCounts(block("114 filings were found."), "")).toBeNull();
  });

  it("anything that is not a TextBlock is left alone", () => {
    const card = 'f1 = FilingCard("lda:x", [{label: "Income", value: "$50,000"}])\n';
    expect(scrubProseCounts(card, line)).toBe(card);
  });
});

describe("the coverage line is said once per answer (Task 27)", () => {
  // Live 2026-12-17, "Who lobbies for Anthropic?": seven TextBlocks each lost a count sentence and each got the line.
  const LINE = "What the app read: 49 filings from the Senate LDA search.";
  it("goes to the first TextBlock that lost a sentence, and to no other", () => {
    const scrub = onceScrubber(() => LINE);
    expect(scrub('a = TextBlock("Aquia filed 7 reports. It lobbies on AI.")')).toBe(`a = TextBlock(${JSON.stringify(`It lobbies on AI. ${LINE}`)})`);
    expect(scrub('b = TextBlock("Fierce filed 2 reports. It lobbies on chips.")')).toBe('b = TextBlock("It lobbies on chips.")');
  });
  it("the same block sent again as it streams keeps the line", () => {
    const scrub = onceScrubber(() => LINE);
    scrub('a = TextBlock("Aquia filed 7 reports.")');
    expect(scrub('a = TextBlock("Aquia filed 7 reports. It lobbies on AI.")')).toContain(LINE);
  });
});
