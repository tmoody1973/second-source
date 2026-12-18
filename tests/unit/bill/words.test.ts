// The bill card's words, written by code from the stage, in both wordings: what each step means and what has to happen next.
// Records and dates only: no step says why anything happened.
import { describe, expect, it } from "vitest";
import { billDate, hereLine, partyState, readWindow, stepLabel, stepSentence } from "@/lib/bill/words";
import type { TrackProps } from "@/lib/openui/bill-schema";

const steps = (states: string[], extra: Partial<TrackProps["steps"][number]>[] = []): TrackProps["steps"] =>
  (["introduced", "committee", "first", "second", "president", "law"] as const).slice(0, states.length).map((key, i) => ({
    key, state: states[i] as TrackProps["steps"][number]["state"], ...(key === "committee" || key === "first" ? { chamber: "Senate" as const } : key === "second" ? { chamber: "House" as const } : {}), ...(extra[i] ?? {}),
  }));
const inCommittee: TrackProps = { kind: "bill", origin: "Senate", outcome: "active", steps: steps(["done", "here", "ahead", "ahead", "ahead", "ahead"], [{ date: "2025-07-24" }, { date: "2025-07-24" }]) };

describe("bill words", () => {
  it("dates: Everyone reads Jul 24, 2025; Reporter keeps the record's date", () => {
    expect(billDate("2025-07-24", true)).toBe("Jul 24, 2025");
    expect(billDate("2025-07-24", false)).toBe("2025-07-24");
  });

  it("party and state", () => {
    expect(partyState({ party: "D", state: "VT" }, true)).toBe("Democrat, Vermont");
    expect(partyState({ party: "R", state: "TN" }, false)).toBe("R-TN");
    expect(partyState({ party: "D", state: "VA", district: 11 }, false)).toBe("D-VA-11");
    expect(partyState({ party: "D", state: "VA", district: 11 }, true)).toBe("Democrat, Virginia's 11th district");
    expect(partyState({ party: "ID", state: "ME" }, true)).toBe("Independent Democrat, Maine");
  });

  it("labels follow the chamber that came first", () => {
    const t = inCommittee.steps;
    expect(t.map((s) => stepLabel(s, "bill", false))).toEqual(["Introduced", "In committee", "Passed Senate", "Passed House", "To President", "Law"]);
    expect(t.map((s) => stepLabel(s, "bill", true))).toEqual(["Introduced", "In committee", "Passed the Senate", "Passed the House", "Sent to the President", "Became law"]);
    expect(stepLabel({ ...t[1]!, reported: true }, "bill", false)).toBe("Reported");
    expect(stepLabel({ ...t[2]!, chamber: "Senate" }, "simple", true)).toBe("Agreed to by the Senate");
  });

  it("you are here: the step, its chamber and since when", () => {
    expect(hereLine(inCommittee, true)).toBe("In a Senate committee since Jul 24, 2025");
    expect(hereLine(inCommittee, false)).toBe("In committee (Senate) since 2025-07-24");
    const law: TrackProps = { ...inCommittee, outcome: "law", law: "119-12", steps: steps(["done", "done", "done", "done", "done", "here"], [{}, {}, {}, {}, {}, { date: "2025-05-19" }]) };
    expect(hereLine(law, true)).toBe("Became law on May 19, 2025 (Public Law 119-12)");
  });

  it("each step says what it means and what has to happen next, in both wordings", () => {
    const committee = inCommittee.steps[1]!;
    expect(stepSentence(committee, inCommittee, true)).toBe("A Senate committee has the bill. To move on, the committee has to approve it, or the full Senate has to vote to take it up without the committee.");
    expect(stepSentence(committee, inCommittee, false)).toBe("Referred to committee. Next: a committee report or discharge, then a vote of the full Senate.");
    expect(stepSentence(inCommittee.steps[2]!, inCommittee, true)).toBe("The Senate passes it. Next, the House has to pass the same text.");
    expect(stepSentence(inCommittee.steps[4]!, inCommittee, true)).toMatch(/^Congress sends it to the President, who has 10 days, not counting Sundays, to sign it or veto it\./);
  });

  it("a veto, an override vote, a failed vote and an ended Congress are said as the record gives them", () => {
    const vetoed: TrackProps = { ...inCommittee, outcome: "vetoed", outcomeAction: { date: "2023-03-20", text: "Vetoed by President." }, overrides: [{ date: "2023-03-23", text: "Failed of passage in House over veto" }], steps: steps(["done", "done", "done", "done", "here", "ahead"]) };
    expect(stepSentence(vetoed.steps[4]!, vetoed, true)).toBe("The President vetoed it on Mar 20, 2023. It becomes law only if two thirds of both chambers vote to override the veto. A vote to override failed in the House on Mar 23, 2023.");
    const failed: TrackProps = { ...inCommittee, outcome: "failed", steps: steps(["done", "done", "failed", "ahead", "ahead", "ahead"], [{}, {}, { date: "2026-03-01" }]) };
    expect(stepSentence(failed.steps[2]!, failed, true)).toBe("The Senate voted it down on Mar 1, 2026. It moves no further unless the Senate takes it up again.");
    const ended: TrackProps = { ...inCommittee, outcome: "ended", endedOn: "2027-01-03" };
    expect(stepSentence(ended.steps[1]!, ended, true)).toMatch(/ The 119th Congress ended on Jan 3, 2027 with the bill at this step, so it can no longer move; it would have to be introduced again\.$/);
  });

  it("resolutions: a simple one goes no further; a constitutional amendment skips the President", () => {
    const simple: TrackProps = { kind: "simple", origin: "Senate", outcome: "adopted", steps: steps(["done", "skipped", "here"]) };
    expect(stepSentence(simple.steps[2]!, simple, true)).toBe("The Senate agreed to it. A resolution of one chamber goes no further: not to the other chamber, not to the President.");
    expect(stepSentence(simple.steps[1]!, simple, true)).toBe("The record shows no committee step: the Senate took it up directly.");
    const amendment: TrackProps = { kind: "amendment", origin: "Senate", outcome: "adopted", steps: steps(["done", "done", "done", "here"]) };
    expect(stepSentence(amendment.steps[3]!, amendment, true)).toBe("The House passed it too. A constitutional amendment does not go to the President: three quarters of the states have to ratify it.");
  });

  it("never says why: no motive words in any sentence", () => {
    const all = [true, false].flatMap((plain) => inCommittee.steps.map((s) => stepSentence(s, inCommittee, plain)));
    for (const s of all) expect(s).not.toMatch(/\b(because|in order to|lobbied for|lobbied against|influence|pressure|so that)\b/i);
  });

  it("a private law is called one, and each override vote is said in turn (review minors)", () => {
    const law: TrackProps = { ...inCommittee, outcome: "law", law: "119-1", privateLaw: true, steps: steps(["done", "done", "done", "done", "done", "here"], [{}, {}, {}, {}, {}, { date: "2025-12-01" }]) };
    expect(hereLine(law, true)).toBe("Became law on Dec 1, 2025 (Private Law 119-1)");
    expect(stepSentence(law.steps[5]!, law, false)).toBe("Became Private Law 119-1, 2025-12-01.");
    const two: TrackProps = { ...inCommittee, outcome: "vetoed", outcomeAction: { date: "2023-03-20", text: "Vetoed by President." }, overrides: [{ date: "2023-04-10", text: "Passed House over veto" }, { date: "2023-04-20", text: "Failed of passage in Senate over veto" }], steps: steps(["done", "done", "done", "done", "here", "ahead"]) };
    expect(stepSentence(two.steps[4]!, two, false)).toBe("Vetoed by President, 2023-03-20. Becomes law only by a two-thirds override vote in both chambers. Override passed House, 2023-04-10. Override failed in Senate, 2023-04-20.");
  });

  it("after the second chamber changes the text, next is the first chamber agreeing, never the President (review I5)", () => {
    const t: TrackProps = { ...inCommittee, steps: steps(["done", "done", "done", "here", "ahead", "ahead"], [{}, {}, {}, { amended: true }]) };
    expect(stepSentence(t.steps[3]!, t, true)).toBe("The House passed it with changes. Next, the Senate has to agree to the changes before it can go to the President.");
    expect(stepSentence(t.steps[3]!, t, false)).toBe("Passed the House with an amendment. Next: the Senate acts on the House amendment.");
    const plain: TrackProps = { ...inCommittee, steps: steps(["done", "done", "done", "here", "ahead", "ahead"]) };
    expect(stepSentence(plain.steps[3]!, plain, true)).toBe("The House passed the same text. Next, it goes to the President.");
  });
});

// Job C (2026-12-17): a partial list says which part of the search was read and the days the filings read were posted.
describe("what a partial bill read covers", () => {
  const w = { numbers: "whole" as const, title: "none" as const, posted: { from: "2022-10-20", to: "2024-05-24" } };
  it("says which searches were read and the posting days, in both wordings, from the records", () => {
    expect(readWindow(w, true)).toBe("The searches for the bill's number were read in full; the search for its title was not read. The app asked lda.gov for the newest forms first; the forms read were posted from Oct 20, 2022 to May 24, 2024.");
    expect(readWindow(w, false)).toBe("Bill-number searches: read in full; title search: not read. Newest filings requested first; the filings read were posted 2022-10-20 to 2024-05-24.");
  });
  it("a bill with no short title has no title search to speak of; nothing known says nothing", () => {
    expect(readWindow({ numbers: "part" }, false)).toBe("Bill-number searches: read in part.");
    expect(readWindow({}, true)).toBe("");
  });
});
