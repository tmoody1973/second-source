// Where a bill is in the process (the bill card, BillTimeline), worked out in code from Congress.gov's own actions; the model
// never decides it. Each step is reached only by an action that says so, dated by that action. A step the record skips (a bill
// that never went to committee) is "skipped", never given a date. Records and dates only: no step says why anything happened.
//
// Action codes are the Library of Congress's (sourceSystem 9, congress.gov/help/field-values/action-codes); the text tests
// cover actions that carry no code. 8000/17000 passed or agreed to in the House/Senate, 9000/18000 failed there, 28000
// presented to the President, 31000 vetoed, 36000 became law.
import { congressEnds } from "@/lib/plain/summary";
import type { BillAction, CongressBill } from "@/lib/sources/congress";

export type Chamber = "House" | "Senate";
export type TrackKind = "bill" | "joint" | "amendment" | "concurrent" | "simple";
export type StepKey = "introduced" | "committee" | "first" | "second" | "president" | "law";
export type StepState = "done" | "here" | "failed" | "skipped" | "ahead";
export type Dated = { readonly date: string; readonly text: string };

export type TrackStep = {
  readonly key: StepKey;
  /** The chamber the step happens in: the committee and the first vote are the origin chamber's. */
  readonly chamber?: Chamber;
  readonly state: StepState;
  /** The date of the action that reached this step; null when the record has no such action. */
  readonly date: string | null;
  readonly action: string | null;
  /** The committee step only: the most recent action while the bill sat at this step, when it is a different one. */
  readonly latest?: Dated;
  /** The committee step only: the committee reported it, or it was placed on a calendar. */
  readonly reported?: boolean;
  /** The second chamber's step only: it passed the measure with an amendment, so the first chamber has to agree to it. */
  readonly amended?: boolean;
};

export type BillTrack = {
  readonly kind: TrackKind;
  readonly origin: Chamber;
  readonly steps: readonly TrackStep[];
  readonly outcome: "active" | "law" | "adopted" | "vetoed" | "failed" | "ended";
  /** The veto, when there is one. */
  readonly outcomeAction?: Dated;
  /** Every vote to override a veto, oldest first, whatever its result. */
  readonly overrides?: readonly Dated[];
  /** "119-12": the law's number. */
  readonly law?: string;
  /** The law is a private law ("Became Private Law"), not a public one. */
  readonly privateLaw?: boolean;
  /** The day the bill's Congress ended, when it ended before the bill finished. */
  readonly endedOn?: string;
};

const KIND: Readonly<Record<string, TrackKind>> = { SRES: "simple", HRES: "simple", SCONRES: "concurrent", HCONRES: "concurrent", SJRES: "joint", HJRES: "joint" };
const STEPS: Readonly<Record<TrackKind, readonly StepKey[]>> = {
  bill: ["introduced", "committee", "first", "second", "president", "law"],
  joint: ["introduced", "committee", "first", "second", "president", "law"],
  amendment: ["introduced", "committee", "first", "second"],
  concurrent: ["introduced", "committee", "first", "second"],
  simple: ["introduced", "committee", "first"],
};

const kindOf = (b: CongressBill): TrackKind => {
  const k = KIND[b.type.toUpperCase()] ?? "bill";
  return k === "joint" && /amendment to the Constitution/i.test(b.title) ? "amendment" : k;
};

const is = (a: BillAction, codes: readonly string[], text: RegExp): boolean => (a.actionCode !== undefined && codes.includes(a.actionCode)) || text.test(a.text);
const passedIn = (ch: Chamber) => (a: BillAction) => is(a, [ch === "House" ? "8000" : "17000"], new RegExp(`^(Passed/agreed to in ${ch}|Passed ${ch}\\b)`));
const failedIn = (ch: Chamber) => (a: BillAction) => is(a, [ch === "House" ? "9000" : "18000"], new RegExp(`^Failed of passage/not agreed to in ${ch}`));
const INTRODUCED = (a: BillAction) => is(a, ["1000", "10000", "Intro-H"], /^Introduced in (the )?(House|Senate)/);
const REFERRED = (a: BillAction) => a.type === "Committee" || (a.type === "IntroReferral" && /referred to/i.test(a.text));
const REPORTED = (a: BillAction) => is(a, ["5000", "14000"], /(Reported by|Reported to (the )?(House|Senate)|Ordered to be reported|Placed on .*Calendar|discharged)/i);
/** Senate Rule XIV: a bill read twice and placed straight on the calendar, never referred (review I4). */
const PLACED = (a: BillAction) => /Placed on .*Calendar/i.test(a.text);
const PRESENTED = (a: BillAction) => is(a, ["28000"], /^Presented to President/);
const SIGNED = (a: BillAction) => /^Signed by President/.test(a.text);
const VETOED = (a: BillAction) => is(a, ["31000"], /^(Pocket )?Vetoed by President/i);
const BECAME = (a: BillAction) => /^Became (Public|Private) Law/.test(a.text);
const OVERRIDE = (a: BillAction) => /over veto/i.test(a.text);
const AMENDED = /\bwith (an )?amendments?\b|\bas amended\b/i;

const dated = (a: BillAction | undefined): Dated | undefined => (a ? { date: a.actionDate, text: a.text } : undefined);

export function billTrack(b: CongressBill, today: string): BillTrack {
  const kind = kindOf(b);
  const origin: Chamber = b.originChamber === "House" || b.originChamber === "Senate" ? b.originChamber : b.type.toUpperCase().startsWith("S") ? "Senate" : "House";
  const other: Chamber = origin === "Senate" ? "House" : "Senate";
  // Oldest first; Congress.gov lists newest first, and same-day actions keep their order reversed.
  const acts = [...b.actions].reverse().sort((x, y) => x.actionDate.localeCompare(y.actionDate));
  const first = (p: (a: BillAction) => boolean) => acts.find(p);
  const last = (p: (a: BillAction) => boolean) => acts.findLast(p);

  const became = first(BECAME) ?? first(SIGNED);
  const lawNo = b.laws?.[0]?.number ?? /No: ([\d-]+)/.exec(became?.text ?? "")?.[1];
  const found: Record<StepKey, BillAction | undefined> = {
    introduced: first(INTRODUCED),
    committee: first(REFERRED),
    first: first(passedIn(origin)),
    second: first(passedIn(other)),
    president: first(PRESENTED),
    law: became,
  };
  const keys = STEPS[kind];
  const reachedAt = (k: StepKey): boolean => k === "introduced" || found[k] !== undefined || (k === "law" && lawNo !== undefined);
  // No referral, but placed on the calendar before any vote: the committee step is skipped, wherever the bill is now.
  const direct = found.committee === undefined && acts.some((a) => PLACED(a) && a.actionDate <= (found.first?.actionDate ?? "9999"));
  const skippedAt = (k: StepKey): boolean => k === "committee" && direct;
  const lastReached = keys.reduce((n, k, i) => (reachedAt(k) ? i : n), 0);
  // A vote that failed in the chamber whose step comes next, skipped steps aside.
  const failStep = keys.findIndex((k, i) => i > lastReached && (k === "first" || k === "second") && first(failedIn(k === "first" ? origin : other)) !== undefined);
  const failed = failStep > lastReached && keys.slice(lastReached + 1, failStep).every(skippedAt) ? failStep : -1;
  const here = failed >= 0 ? failed : lastReached;

  const steps = keys.map((key, i): TrackStep => {
    const a = found[key];
    const chamber = key === "committee" || key === "first" ? origin : key === "second" ? other : undefined;
    const state: StepState = skippedAt(key) ? "skipped" : i === here ? (failed >= 0 ? "failed" : "here") : i > here ? "ahead" : reachedAt(key) ? "done" : "skipped";
    const failAction = state === "failed" ? first(failedIn(chamber as Chamber)) : undefined;
    const date = failAction?.actionDate ?? a?.actionDate ?? (key === "introduced" ? (b.introducedDate ?? null) : null);
    const base = { key, ...(chamber ? { chamber } : {}), state, date, action: failAction?.text ?? a?.text ?? null };
    if (key === "second" && a && AMENDED.test(a.text)) return { ...base, amended: true };
    if (key !== "committee") return base;
    const until = found.first?.actionDate ?? "9999";
    const latest = acts.filter((x) => x.actionDate < until || (x.actionDate === until && x !== found.first)).at(-1);
    const sinceReferral = a ? acts.slice(acts.indexOf(a)) : [];
    return {
      ...base,
      reported: sinceReferral.some((x) => x.actionDate < until && REPORTED(x)),
      ...(latest && a && latest !== a && latest.text !== a.text && state === "here" ? { latest: { date: latest.actionDate, text: latest.text } } : {}),
    };
  });

  const vetoed = last(VETOED);
  const isLaw = keys.includes("law") && reachedAt("law");
  const finished = isLaw || (kind !== "bill" && kind !== "joint" && lastReached === keys.length - 1);
  const outcome: BillTrack["outcome"] = isLaw ? "law" : finished ? "adopted" : vetoed ? "vetoed" : failed >= 0 ? "failed" : today >= congressEnds(b.congress) ? "ended" : "active";
  // One vote per chamber and day: Congress.gov writes a vote twice, once under its action code.
  const overrides = vetoed ? acts.filter((a) => a.actionDate >= vetoed.actionDate && OVERRIDE(a)).filter((a, i, xs) => xs.findIndex((x) => x.actionDate === a.actionDate && /Senate/.test(x.text) === /Senate/.test(a.text)) === i) : [];
  return {
    kind,
    origin,
    steps,
    outcome,
    ...(vetoed ? { outcomeAction: dated(vetoed) } : {}),
    ...(overrides.length > 0 ? { overrides: overrides.map((a) => dated(a) as Dated) } : {}),
    ...(isLaw && lawNo ? { law: lawNo } : {}),
    ...(isLaw && /Private Law/.test(became?.text ?? "") ? { privateLaw: true } : {}),
    ...(outcome === "ended" ? { endedOn: congressEnds(b.congress) } : {}),
  };
}
