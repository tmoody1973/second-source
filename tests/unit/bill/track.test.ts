// The bill card's stage, worked out by code from Congress.gov's actions, never by the model. Real records: S. 2455 and
// S. 1367 (in committee), S. 4591 (reported, on the calendar), S. 146 (law), H.J.Res. 30 of the 118th (vetoed, override
// failed) and S.Res. 1 (a simple resolution, agreed to).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { billTrack } from "@/lib/bill/track";
import type { BillAction, CongressBill } from "@/lib/sources/congress";

type Rec = { bill: { bill: Record<string, unknown> }; actions: { actions: BillAction[] } };
const fx = (n: string): CongressBill => {
  const r = JSON.parse(readFileSync(`tests/fixtures/congress/${n}.json`, "utf8")) as Rec;
  const b = r.bill.bill;
  return {
    congress: Number(b.congress), type: String(b.type), number: String(b.number), title: String(b.title), introducedDate: b.introducedDate as string,
    originChamber: b.originChamber as string, sponsors: [], cosponsors: [], committees: [], actions: r.actions.actions,
    latestAction: b.latestAction as CongressBill["latestAction"], laws: (b.laws as CongressBill["laws"]) ?? [],
  };
};
const TODAY = "2026-12-17";
const states = (t: ReturnType<typeof billTrack>) => t.steps.map((s) => `${s.key}:${s.state}`);

describe("billTrack", () => {
  it("S. 2455: introduced and referred the same day; you are here is the committee", () => {
    const t = billTrack(fx("s2455-119"), TODAY);
    expect(t.kind).toBe("bill");
    expect(t.origin).toBe("Senate");
    expect(states(t)).toEqual(["introduced:done", "committee:here", "first:ahead", "second:ahead", "president:ahead", "law:ahead"]);
    expect(t.steps.map((s) => s.chamber ?? null)).toEqual([null, "Senate", "Senate", "House", null, null]);
    expect(t.steps[0]).toMatchObject({ date: "2025-07-24", action: "Introduced in Senate" });
    expect(t.steps[1]).toMatchObject({ date: "2025-07-24", action: "Read twice and referred to the Committee on the Judiciary." });
    expect(t.outcome).toBe("active");
  });

  it("S. 4591: reported by the committee and placed on the calendar is still the committee step, with its latest action", () => {
    const t = billTrack(fx("s4591-119"), TODAY);
    expect(states(t).slice(0, 3)).toEqual(["introduced:done", "committee:here", "first:ahead"]);
    expect(t.steps[1]?.latest?.text).toMatch(/Placed on Senate Legislative Calendar/);
    expect(t.steps[1]?.reported).toBe(true);
    expect(billTrack(fx("s2455-119"), TODAY).steps[1]?.reported).toBe(false);
  });

  it("S. 146: a law, each step dated from its own action, and the law's number", () => {
    const t = billTrack(fx("s146-119"), TODAY);
    expect(states(t)).toEqual(["introduced:done", "committee:done", "first:done", "second:done", "president:done", "law:here"]);
    expect(t.steps.map((s) => s.date)).toEqual(["2025-01-16", "2025-01-16", "2025-02-13", "2025-04-28", "2025-05-19", "2025-05-19"]);
    expect(t.steps[2]?.action).toMatch(/^Passed\/agreed to in Senate/);
    expect(t.steps[3]?.action).toMatch(/^Passed\/agreed to in House/);
    expect(t.steps[5]?.action).toBe("Became Public Law No: 119-12.");
    expect(t.outcome).toBe("law");
    expect(t.law).toBe("119-12");
  });

  it("H.J.Res. 30 (118th): a joint resolution, House first, vetoed, and the override failed; the Congress has ended", () => {
    const t = billTrack(fx("hjres30-118"), TODAY);
    expect(t.kind).toBe("joint");
    expect(t.origin).toBe("House");
    expect(t.steps.map((s) => s.chamber ?? null)).toEqual([null, "House", "House", "Senate", null, null]);
    expect(states(t)).toEqual(["introduced:done", "committee:done", "first:done", "second:done", "president:here", "law:ahead"]);
    expect(t.outcome).toBe("vetoed");
    expect(t.outcomeAction).toMatchObject({ date: "2023-03-20", text: "Vetoed by President." });
    expect(t.overrides?.[0]).toMatchObject({ date: "2023-03-23" });
    expect(t.overrides?.[0]?.text).toMatch(/^Failed of passage in House over veto/);
  });

  it("S.Res. 1: a simple resolution has three steps and ends when the Senate agrees to it", () => {
    const t = billTrack({ ...fx("sres1-119") }, TODAY);
    expect(t.kind).toBe("simple");
    expect(states(t)).toEqual(["introduced:done", "committee:skipped", "first:here"]);
    expect(t.outcome).toBe("adopted");
  });

  it("a constitutional amendment does not go to the President", () => {
    const t = billTrack({ ...fx("s2455-119"), type: "SJRES", title: "Proposing an amendment to the Constitution of the United States relative to ..." }, TODAY);
    expect(t.kind).toBe("amendment");
    expect(t.steps.map((s) => s.key)).toEqual(["introduced", "committee", "first", "second"]);
  });

  it("a concurrent resolution goes to both chambers and not to the President", () => {
    const t = billTrack({ ...fx("s2455-119"), type: "SCONRES" }, TODAY);
    expect(t.kind).toBe("concurrent");
    expect(t.steps.map((s) => s.key)).toEqual(["introduced", "committee", "first", "second"]);
  });

  it("a vote that fails in a chamber marks that step failed", () => {
    const b = fx("s2455-119");
    const failed = { ...b, actions: [{ actionDate: "2026-03-01", text: "Failed of passage/not agreed to in Senate: Cloture motion not invoked.", type: "Floor", actionCode: "18000" }, ...b.actions] };
    const t = billTrack(failed, TODAY);
    expect(states(t).slice(1, 3)).toEqual(["committee:done", "first:failed"]);
    expect(t.outcome).toBe("failed");
  });

  it("a bill still in committee when its Congress ended is marked ended", () => {
    const t = billTrack(fx("s2455-119"), "2027-01-03");
    expect(t.outcome).toBe("ended");
    expect(t.endedOn).toBe("2027-01-03");
  });

  it("no actions at all: introduced from the bill's own date, nothing else reached", () => {
    const t = billTrack({ ...fx("s2455-119"), actions: [] }, TODAY);
    expect(states(t)).toEqual(["introduced:here", "committee:ahead", "first:ahead", "second:ahead", "president:ahead", "law:ahead"]);
    expect(t.steps[0]).toMatchObject({ date: "2025-07-24", action: null });
  });
});

// Review I4 and the track minors. Real records: S. 5 (119th, the Laken Riley Act) went straight to the Senate calendar under
// Rule XIV with no referral; H.R. 2882 (118th) passed the Senate with an amendment. Each is cut to a day in its history.
const upTo = (b: CongressBill, day: string): CongressBill => ({ ...b, actions: b.actions.filter((a) => a.actionDate <= day), laws: [] });
const act = (actionDate: string, text: string, extra: Partial<BillAction> = {}): BillAction => ({ actionDate, text, type: "Floor", ...extra }) as BillAction;

describe("billTrack: a Senate bill placed on the calendar with no committee (review I4)", () => {
  it("S. 5 on the calendar: the committee step is skipped, never 'a committee studies it'", () => {
    const t = billTrack(upTo(fx("s5-119"), "2025-01-07"), TODAY);
    expect(states(t)).toEqual(["introduced:here", "committee:skipped", "first:ahead", "second:ahead", "president:ahead", "law:ahead"]);
  });

  it("a failed vote after a skipped committee is shown as failed", () => {
    const b = upTo(fx("s5-119"), "2025-01-07");
    const t = billTrack({ ...b, actions: [act("2025-01-20", "Failed of passage/not agreed to in Senate: by Yea-Nay Vote. 40 - 59.", { actionCode: "18000" }), ...b.actions] }, TODAY);
    expect(states(t).slice(0, 3)).toEqual(["introduced:done", "committee:skipped", "first:failed"]);
    expect(t.outcome).toBe("failed");
  });

  it("S. 5 as it became law still shows the committee skipped", () => {
    expect(states(billTrack(fx("s5-119"), TODAY))).toEqual(["introduced:done", "committee:skipped", "first:done", "second:done", "president:done", "law:here"]);
  });
});

describe("billTrack: minors", () => {
  const base = fx("s2455-119");
  it("a committee discharged of the bill reads as out of committee", () => {
    const t = billTrack({ ...base, actions: [act("2025-09-01", "Senate Committee on the Judiciary discharged by Unanimous Consent.", { type: "Discharge" }), ...base.actions] }, TODAY);
    expect(t.steps[1]?.reported).toBe(true);
  });

  it("a private law is said to be private", () => {
    const passed = [
      act("2025-12-01", "Became Private Law No: 119-1."), act("2025-11-20", "Presented to President.", { actionCode: "28000" }),
      act("2025-11-10", "Passed/agreed to in House: Passed without objection.", { actionCode: "8000" }), act("2025-10-01", "Passed/agreed to in Senate: Passed Senate without amendment by Unanimous Consent.", { actionCode: "17000" }),
    ];
    const t = billTrack({ ...base, actions: [...passed, ...base.actions] }, TODAY);
    expect(t.outcome).toBe("law");
    expect(t).toMatchObject({ law: "119-1", privateLaw: true });
  });

  it("every vote to override a veto is kept, in order", () => {
    const t = billTrack(fx("hjres30-118"), TODAY);
    const more = { ...fx("hjres30-118"), actions: [act("2023-04-20", "Failed of passage in Senate over veto by Yea-Nay Vote. 40 - 55."), act("2023-04-10", "Passed House over veto by Yea-Nay Vote. 300 - 120.")] };
    const both = billTrack({ ...more, actions: [...more.actions, ...fx("hjres30-118").actions.filter((a) => !/over veto/i.test(a.text))] }, TODAY);
    expect(t.overrides?.length).toBe(1);
    expect(both.overrides?.map((o) => o.text)).toEqual(["Passed House over veto by Yea-Nay Vote. 300 - 120.", "Failed of passage in Senate over veto by Yea-Nay Vote. 40 - 55."]);
  });
});

describe("billTrack: the second chamber changed the text (review I5)", () => {
  it("H.R. 2882 (118th) on the day the Senate passed it with an amendment: the second step is marked amended", () => {
    const t = billTrack(upTo(fx("hr2882-118"), "2024-03-12"), TODAY);
    expect(states(t).slice(2, 4)).toEqual(["first:done", "second:here"]);
    expect(t.steps[3]?.amended).toBe(true);
    expect(t.steps[2]?.amended).toBeUndefined();
    expect(billTrack(fx("s146-119"), TODAY).steps[3]?.amended).toBeUndefined();
  });
});
