// The bill card's words: step labels, the "you are here" line, and one sentence per step saying what the step means and what
// has to happen next. Written by code from the stage (lib/bill/track.ts), in both wordings: Everyone reads plain words and
// "Jul 24, 2025"; the Reporter reads Congress's terms and the record's dates. Records and dates only: no sentence says why
// anything happened. Pure, so the browser draws it.
import type { TrackProps, TrackStepProps } from "@/lib/openui/bill-schema";
import type { PartRead } from "@/lib/sources/result";

type Kind = TrackProps["kind"];
type Chamber = "House" | "Senate";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const ordinal = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/** "2025-07-24": "Jul 24, 2025" for Everyone, the record's own date for the Reporter. */
export function billDate(iso: string, plain: boolean): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return plain ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : `${m[1]}-${m[2]}-${m[3]}`;
}

const PARTY: Readonly<Record<string, string>> = { D: "Democrat", R: "Republican", I: "Independent", ID: "Independent Democrat", L: "Libertarian" };
const STATE: Readonly<Record<string, string>> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  DC: "District of Columbia", PR: "Puerto Rico", GU: "Guam", VI: "U.S. Virgin Islands", AS: "American Samoa", MP: "Northern Mariana Islands",
};

/** "D-VT" for the Reporter; "Democrat, Vermont" for Everyone. A House member's district follows. */
export function partyState(m: { party: string; state: string; district?: number }, plain: boolean): string {
  if (!plain) return `${m.party}-${m.state}${m.district ? `-${m.district}` : ""}`;
  const state = STATE[m.state] ?? m.state;
  return `${PARTY[m.party] ?? m.party}, ${m.district ? `${state}'s ${ordinal(m.district)} district` : state}`;
}

export const partyWord = (p: string): string => PARTY[p] ?? p;

const noun = (k: Kind): string => (k === "bill" ? "bill" : "resolution");
const agrees = (k: Kind): boolean => k === "simple" || k === "concurrent";
const otherOf = (c: Chamber): Chamber => (c === "Senate" ? "House" : "Senate");
const lawKind = (t: TrackProps): string => (t.privateLaw ? "Private Law" : "Public Law");

export function stepLabel(s: TrackStepProps, kind: Kind, plain: boolean): string {
  const c = s.chamber ?? "Senate";
  switch (s.key) {
    case "introduced":
      return "Introduced";
    case "committee":
      return s.reported ? "Reported" : "In committee";
    case "first":
    case "second":
      if (s.state === "failed") return plain ? `Voted down in the ${c}` : `Failed in ${c}`;
      if (agrees(kind)) return plain ? `Agreed to by the ${c}` : `Agreed to in ${c}`;
      return plain ? `Passed the ${c}` : `Passed ${c}`;
    case "president":
      return plain ? "Sent to the President" : "To President";
    case "law":
      return plain ? "Became law" : "Law";
  }
}

/** The line under the track: where the bill is now. */
export function hereLine(t: TrackProps, plain: boolean): string {
  const s = t.steps.find((x) => x.state === "here" || x.state === "failed") ?? t.steps[0];
  if (!s) return "";
  const on = (d: string | undefined) => (d ? `${plain ? " on " : " "}${billDate(d, plain)}` : "");
  const c = s.chamber ?? t.origin;
  switch (s.key) {
    case "introduced":
      return `Introduced in the ${t.origin}${on(s.date)}`;
    case "committee":
      if (s.reported) return plain ? `Out of a ${c} committee, waiting for a vote of the full ${c}` : `Reported (${c}); awaiting floor action`;
      return plain ? `In a ${c} committee${s.date ? ` since ${billDate(s.date, true)}` : ""}` : `In committee (${c})${s.date ? ` since ${s.date}` : ""}`;
    case "first":
    case "second":
      if (s.state === "failed") return plain ? `Voted down in the ${c}${on(s.date)}` : `Failed of passage in ${c}${on(s.date)}`;
      return `${stepLabel(s, t.kind, plain)}${on(s.date)}`;
    case "president":
      if (t.outcome === "vetoed" && t.outcomeAction) return `${plain ? "Vetoed by the President" : "Vetoed"}${on(t.outcomeAction.date)}`;
      return `${plain ? "Sent to the President" : "Presented to President"}${on(s.date)}`;
    case "law":
      return plain ? `Became law${on(s.date)}${t.law ? ` (${lawKind(t)} ${t.law})` : ""}` : `Became ${lawKind(t)} ${t.law ?? ""}${on(s.date)}`.replace("  ", " ");
  }
}

function chamberSentence(s: TrackStepProps, t: TrackProps, plain: boolean): string {
  const c = s.chamber ?? t.origin;
  const o = otherOf(c);
  const past = s.state === "done" || s.state === "here";
  const showNext = s.state === "here" || s.state === "ahead";
  if (s.state === "failed") {
    const d = s.date ? billDate(s.date, plain) : "";
    return plain ? `The ${c} voted it down${d ? ` on ${d}` : ""}. It moves no further unless the ${c} takes it up again.` : `Failed of passage in the ${c}${d ? `, ${d}` : ""}. Moves no further unless reconsidered.`;
  }
  const first = s.key === "first";
  if (!plain) {
    const did = agrees(t.kind) ? `Agreed to in the ${c}.` : `Passed the ${c}${t.kind === "amendment" ? " by two thirds" : ""}.`;
    if (t.kind === "simple") return `${did} A simple resolution ends here.`;
    if (!first && t.kind === "concurrent") return `${did} A concurrent resolution does not go to the President.`;
    if (!first && t.kind === "amendment") return `${did} Not presented to the President; goes to the states for ratification.`;
    if (!first && s.amended) return `Passed the ${c} with an amendment.${showNext ? ` Next: the ${o} acts on the ${c} amendment.` : ""}`;
    return `${did}${showNext ? (first ? ` Next: the ${o} acts on the same text.` : " Next: presentment to the President.") : ""}`;
  }
  const verb = agrees(t.kind) ? (past ? "agreed to" : "agrees to") : past ? "passed" : "passes";
  if (t.kind === "simple") return `The ${c} ${verb} it. A resolution of one chamber goes no further: not to the other chamber, not to the President.`;
  if (first) {
    const head = `The ${c} ${verb} it${t.kind === "amendment" ? ", by a two-thirds vote" : ""}.`;
    if (!showNext) return head;
    return `${head} Next, the ${o} has to ${agrees(t.kind) ? "agree to it too" : t.kind === "amendment" ? "pass it too, by two thirds" : "pass the same text"}.`;
  }
  if (t.kind === "concurrent") return `The ${c} ${verb} it too. A concurrent resolution goes no further: it does not go to the President.`;
  if (t.kind === "amendment") return `The ${c} ${verb} it too. A constitutional amendment does not go to the President: three quarters of the states have to ratify it.`;
  // The second chamber changed the text: the first has to agree before anything goes to the President (review I5).
  if (s.amended) return `The ${c} ${verb} it with changes.${showNext ? ` Next, the ${o} has to agree to the changes before it can go to the President.` : ""}`;
  return `The ${c} ${verb} the same text.${showNext ? " Next, it goes to the President." : ""}`;
}

function presidentSentence(s: TrackStepProps, t: TrackProps, plain: boolean): string {
  const d = (x: string) => billDate(x, plain);
  if (s.state === "here" && t.outcome === "vetoed" && t.outcomeAction) {
    const pocket = /pocket/i.test(t.outcomeAction.text);
    // Every override vote, oldest first: one chamber can vote to override and the other fail to.
    const votes = (t.overrides ?? []).map((ov) => ({ ch: /Senate/.test(ov.text) ? "Senate" : "House", failed: /fail/i.test(ov.text), date: d(ov.date) }));
    if (plain) {
      const head = pocket
        ? `The President pocket-vetoed it on ${d(t.outcomeAction.date)}: Congress had adjourned, so the veto cannot be overridden.`
        : `The President vetoed it on ${d(t.outcomeAction.date)}. It becomes law only if two thirds of both chambers vote to override the veto.`;
      return head + votes.map((v) => (v.failed ? ` A vote to override failed in the ${v.ch} on ${v.date}.` : ` The ${v.ch} voted to override on ${v.date}.`)).join("");
    }
    const head = pocket ? `Pocket vetoed, ${d(t.outcomeAction.date)}.` : `Vetoed by President, ${d(t.outcomeAction.date)}. Becomes law only by a two-thirds override vote in both chambers.`;
    return head + votes.map((v) => (v.failed ? ` Override failed in ${v.ch}, ${v.date}.` : ` Override passed ${v.ch}, ${v.date}.`)).join("");
  }
  if (s.state === "ahead") {
    return plain
      ? "Congress sends it to the President, who has 10 days, not counting Sundays, to sign it or veto it. If the President does neither, it becomes law without a signature, unless Congress has adjourned (a pocket veto)."
      : "Presentment to the President: 10 days, Sundays excepted, to sign or veto.";
  }
  const when = s.date ? (plain ? ` on ${d(s.date)}` : `, ${d(s.date)}`) : "";
  if (plain) return `Congress sent it to the President${when}.${s.state === "here" ? " The President has 10 days, not counting Sundays, to sign it or veto it." : ""}`;
  return `Presented to President${when}.${s.state === "here" ? " 10 days, Sundays excepted, to sign or veto." : ""}`;
}

function baseSentence(s: TrackStepProps, t: TrackProps, plain: boolean): string {
  const n = noun(t.kind);
  const o = t.origin;
  switch (s.key) {
    case "introduced":
      if (plain) return `A member of the ${o} introduced the ${n}.${s.state === "here" ? ` Next, it usually goes to a ${o} committee.` : ""}`;
      return `Introduced in the ${o}.${s.state === "here" ? " Next: referral to committee." : ""}`;
    case "committee":
      if (s.state === "skipped") return plain ? `The record shows no committee step: the ${o} took it up directly.` : `No referral in the record; taken up directly in the ${o}.`;
      if (s.state === "ahead") return plain ? `A ${o} committee studies the ${n} and decides whether to send it on.` : `Referral to a ${o} committee.`;
      if (s.state === "done") return plain ? `A ${o} committee had the ${n}.` : "Referred to committee.";
      if (s.reported) return plain ? `The committee step is done: the ${n} was reported or placed on the ${o} calendar. Next, the full ${o} has to vote on it.` : `Reported or placed on the calendar. Next: a vote of the full ${o}.`;
      return plain
        ? `A ${o} committee has the ${n}. To move on, the committee has to approve it, or the full ${o} has to vote to take it up without the committee.`
        : `Referred to committee. Next: a committee report or discharge, then a vote of the full ${o}.`;
    case "first":
    case "second":
      return chamberSentence(s, t, plain);
    case "president":
      return presidentSentence(s, t, plain);
    case "law":
      if (s.state === "ahead") return plain ? "It becomes law when the President signs it, or when Congress overrides a veto." : "Becomes law on signature or veto override.";
      return plain
        ? `It became law${s.date ? ` on ${billDate(s.date, true)}` : ""}${t.law ? ` as ${lawKind(t)} ${t.law}` : ""}.`
        : `Became ${lawKind(t)}${t.law ? ` ${t.law}` : ""}${s.date ? `, ${s.date}` : ""}.`;
  }
}

/** What the step means and what has to happen next; at the step the bill stopped on, when its Congress ended, says so. */
export function stepSentence(s: TrackStepProps, t: TrackProps, plain: boolean): string {
  const base = baseSentence(s, t, plain);
  if (t.outcome !== "ended" || s.state !== "here" || !t.endedOn) return base;
  const congress = (Number(t.endedOn.slice(0, 4)) - 1789) / 2;
  return plain
    ? `${base} The ${ordinal(congress)} Congress ended on ${billDate(t.endedOn, true)} with the ${noun(t.kind)} at this step, so it can no longer move; it would have to be introduced again.`
    : `${base} The ${ordinal(congress)} Congress ended ${t.endedOn}; the ${noun(t.kind)} died at this step.`;
}

const PART: Readonly<Record<PartRead, string>> = { whole: "read in full", part: "read in part", none: "not read" };

/**
 * What a list lda.gov was too busy to finish covers (Job C, 2026-12-17): which of the bill's searches were read, and the first
 * and last day the filings read were posted, from the records. A bill search asks for the newest filings first. "" when
 * nothing is known.
 */
export function readWindow(w: { readonly numbers?: PartRead; readonly title?: PartRead; readonly posted?: { readonly from: string; readonly to: string } }, plain: boolean): string {
  const parts = w.numbers
    ? plain
      ? `The searches for the bill's number were ${PART[w.numbers]}${w.title ? `; the search for its title was ${PART[w.title]}` : ""}.`
      : `Bill-number searches: ${PART[w.numbers]}${w.title ? `; title search: ${PART[w.title]}` : ""}.`
    : "";
  const span = w.posted
    ? plain
      ? `The app asked lda.gov for the newest forms first; the forms read were posted from ${billDate(w.posted.from, true)} to ${billDate(w.posted.to, true)}.`
      : `Newest filings requested first; the filings read were posted ${w.posted.from} to ${w.posted.to}.`
    : "";
  return [parts, span].filter(Boolean).join(" ");
}
