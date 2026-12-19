"use client";
// Every lobbying form on record that names the bill in its Congress, counted in code by the quarter each covers
// (lib/bill/card.ts, lib/bill/load.ts). Each count is written out; the column is only its picture. When the whole set could not
// be read there are no bars, only why: a page-capped list would draw a spike that is not there. When lda.gov was too busy to
// answer every page, the bars count what was read and a notice says how much was not (decision 032). Dates and counts only:
// nothing here says what came of the lobbying.
import { useState } from "react";
import { ordinal, readWindow } from "@/lib/bill/words";
import { useRecordContext } from "@/lib/records/record-context";
import { billsIn } from "@/lib/sources/lda";
import type { BillTimelineProps } from "@/lib/openui/bill-schema";
import { usePlain } from "@/lib/plain/wording-context";
import { LABEL, NOTE } from "../style";

const MONTHS: Readonly<Record<string, string>> = { "1": "Jan–Mar", "2": "Apr–Jun", "3": "Jul–Sep", "4": "Oct–Dec" };
const split = (label: string, plain: boolean): [string, string] => {
  const m = /^Q([1-4]) (\d{4})$/.exec(label);
  if (!m) return [label, ""];
  return [plain ? (MONTHS[m[1] as string] as string) : `Q${m[1]}`, m[2] as string];
};
const forms = (n: number): string => `${n} form${n === 1 ? "" : "s"}`;

type Lobbying = NonNullable<BillTimelineProps["lobbying"]>;
type NotCounted = Extract<Lobbying, { notCounted: string }>;

const yearsOf = (congress: number): string => `${2 * congress + 1787}–${2 * congress + 1788}`;

function whyNot(l: NotCounted, bill: string, plain: boolean): string {
  const none = plain ? "No bars are drawn from a partial list, so none are shown." : "No bars are drawn from a partial list.";
  switch (l.notCounted) {
    case "partial":
      return `More filings name ${bill} than one search reads, so they were not counted. ${none}`;
    case "rate_limited":
      return `lda.gov asked the app to wait${l.retryAfterSec !== undefined ? ` ${l.retryAfterSec} seconds` : ""} before reading more, so the filings were not counted. Open this panel again after that. ${none}`;
    case "late":
      return `The filings that name ${bill} are still being counted. Open this panel again in a minute. ${none}`;
    case "no_bill": // rules I2: Congress.gov answered, with no such bill; a result, not a failure
      return `No bill with this number on Congress.gov, so no filings were counted.`;
    case "bill_record": // fix 4b: without the bill's record no filing's dates can be checked against it
      return `Congress.gov did not answer, so the bill's dates could not be read and the filings that name ${bill} were not counted. ${none}`;
    default:
      return `lda.gov did not answer, so the filings that name ${bill} were not counted. ${none}`;
  }
}

type Busy = NonNullable<Extract<Lobbying, { counted: number }>["busy"]>;
const num = (n: number): string => n.toLocaleString("en-US");

/** lda.gov was too busy to answer every page (the CHIPS run, 2026-12-17): what was read, what was not, and that the full count
 * is not known. Never worded as the whole record. */
function busyNote(b: Busy, terms: string, plain: boolean): string {
  if (b.ceiling) return ceilingNote(b, terms, plain);
  const n = b.searches ?? 1;
  const which = n === 1 ? "one search" : `${n} searches`;
  const parts = [
    b.read !== undefined && b.of !== undefined
      ? plain
        ? `lda.gov was busy partway through ${which}: the app read ${num(b.read)} of ${n === 1 ? "its" : "their"} ${num(b.of)} results`
        : `lda.gov was busy partway through ${which}: ${num(b.read)} of ${n === 1 ? "its" : "their"} ${num(b.of)} results were read`
      : "lda.gov was busy and part of the results were not read",
    ...(b.unanswered ? [plain ? `${b.unanswered} searches got no answer` : `${b.unanswered} searches were not answered`] : []),
    ...(b.unchecked ? [plain ? `for ${num(b.unchecked)} groups of forms, later corrections were not checked` : `amendments were not looked up for ${num(b.unchecked)} report groups`] : []),
  ];
  const window = readWindow(b, plain);
  const kept = b.readAt ? ` ${keptNote(b.readAt, plain)}` : "";
  return `Found by searching lda.gov for ${terms}. ${parts.join("; ")}.${window ? ` ${window}` : ""}${kept} The counts are of what was read; the full count is not known.`;
}

/** A very large bill read to its ceiling of results, newest first (fix 4d): how many it has and how many were read. */
function ceilingNote(b: Busy, terms: string, plain: boolean): string {
  const size = b.read !== undefined && b.of !== undefined ? `This bill has about ${num(b.of)} results on lda.gov; the newest ${num(b.read)} were read.` : "This bill has more results on lda.gov than the app reads; the newest were read.";
  const window = readWindow(b, plain);
  return `Found by searching lda.gov for ${terms}. ${size}${window ? ` ${window}` : ""} The counts are of what was read; the full count is not known.`;
}

/** "4 minutes ago", from when the kept list was read to now (a saved copy opened later says the longer time, which is true). */
function ago(readAt: string): string {
  const min = Math.floor((Date.now() - Date.parse(readAt)) / 60_000);
  if (!(min >= 1)) return "less than a minute ago";
  if (min < 120) return `${min} minute${min === 1 ? "" : "s"} ago`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h} hours ago` : `${Math.floor(h / 24)} days ago`;
}

/** A busy list kept from an earlier read (decision 036): how long ago, and that Try again reads it again. */
function keptNote(readAt: string, plain: boolean): string {
  return plain
    ? `The app read this list ${ago(readAt)} and keeps it for five minutes while lda.gov is busy; Try again reads it again.`
    : `Read ${ago(readAt)} and kept for five minutes while lda.gov is busy; Try again reads it again.`;
}

/** The busy card's Try again: reads the bill again (no model call) and the new card replaces this one. */
function ReadAgain({ bill, congress }: { bill: string; congress: number }) {
  const { onRefetchCard, canRetry } = useRecordContext();
  const [state, setState] = useState<{ kind: "idle" } | { kind: "reading" } | { kind: "failed"; message: string }>({ kind: "idle" });
  const b = billsIn(bill)[0];
  if (!onRefetchCard || canRetry === false || !b) return <p className="text-[13px] text-bone">Ask the question again to read the rest.</p>;
  const nodeId = `bill:${b.type}${b.number}-${congress}`;
  const again = async () => {
    setState({ kind: "reading" });
    const failed = await onRefetchCard(nodeId);
    setState(failed === null ? { kind: "idle" } : { kind: "failed", message: failed });
  };
  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        disabled={state.kind === "reading"}
        onClick={() => void again()}
        className="min-h-11 rounded-none border-2 border-bone bg-panel px-4 text-sm font-semibold uppercase tracking-[0.06em] text-bone disabled:text-mute focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
      >
        {state.kind === "reading" ? "Reading again" : "Try again"}
      </button>
      {state.kind === "reading" ? <p role="status" className="text-[13px]">Reading every lobbying form that names {bill} again. This can take up to a minute.</p> : null}
      {state.kind === "failed" ? <p role="alert" className="text-[13px]">{state.message}</p> : null}
    </div>
  );
}

export function Quarters({ lobbying, bill, congress }: { lobbying: Lobbying; bill: string; congress: number }) {
  const plain = usePlain();
  const caption = plain ? `Lobbying forms that name ${bill}, by three months covered` : `Lobbying filings listing ${bill}, per quarter`;
  if ("notCounted" in lobbying && lobbying.notCounted === "counting") {
    // A first answer streams the card before every form is read: no number until the count lands, the bars' height kept.
    return (
      <figure className="flex flex-col gap-2">
        <figcaption className={LABEL}>{caption}</figcaption>
        <p role="status" className="text-[13px]">{plain ? `Counting the forms that name ${bill}…` : `Counting the filings that name ${bill}…`}</p>
        <div aria-hidden="true" data-placeholder="bars" className="h-20 w-full bg-rule/40 motion-safe:animate-pulse" />
      </figure>
    );
  }
  if ("notCounted" in lobbying) {
    return (
      <figure className="flex flex-col gap-2">
        <figcaption className={LABEL}>{caption}</figcaption>
        <p className="text-[13px]">{whyNot(lobbying, bill, plain)}</p>
      </figure>
    );
  }
  if (lobbying.counted === 0 && !lobbying.busy) {
    return (
      <figure className="flex flex-col gap-2">
        <figcaption className={LABEL}>{caption}</figcaption>
        <p className="text-[13px]">{`No records found: no lobbying filing on record names ${bill} in the ${ordinal(congress)} Congress (${yearsOf(congress)}).`}</p>
      </figure>
    );
  }
  const max = Math.max(1, ...lobbying.quarters.map((q) => q.count));
  const held = lobbying.alsoHeld ? (plain ? `, and ${forms(lobbying.alsoHeld)} the app already had from other searches` : `, plus ${lobbying.alsoHeld} already held from other searches`) : "";
  const terms = `${lobbying.searched.join(", ")}${held}`;
  const coverage = lobbying.busy
    ? null
    : plain
    ? `Counted from all ${forms(lobbying.counted)} on record that name ${bill} in the ${ordinal(congress)} Congress (${yearsOf(congress)}), found by searching lda.gov for ${terms}.`
    : `Counted from all ${lobbying.counted} filings on record that name ${bill} in the ${ordinal(congress)} Congress (${yearsOf(congress)}), found by searching lda.gov for ${terms}; an amendment replaces the report it corrects.`;
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className={LABEL}>{caption}</figcaption>
      {lobbying.quarters.length > 0 ? (
        <ul aria-label="Lobbying forms per quarter" className="flex items-end gap-1.5 overflow-x-auto pb-1">
          {lobbying.quarters.map((q) => {
            const [top, year] = split(q.label, plain);
            return (
              <li key={q.label} className="flex min-w-11 flex-1 flex-col items-center gap-1">
                <span className="sr-only">{`${q.label}: ${forms(q.count)}`}</span>
                <span aria-hidden="true" className="font-mono text-[13px] text-bone">{q.count}</span>
                <span aria-hidden="true" className="flex h-20 w-full items-end bg-rule/40">
                  <span className="block w-full bg-bone" style={{ height: `${(q.count / max) * 100}%` }} />
                </span>
                <span aria-hidden="true" className="flex flex-col items-center font-mono text-[12px] leading-tight text-mute">
                  <span className="text-bone">{top}</span>
                  <span>{year}</span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-[13px]">{lobbying.counted === 0 ? (plain ? `None of the forms read so far names ${bill}.` : `No filing read so far names ${bill}.`) : plain ? "None of these forms names a quarter." : "No filing here names a quarter."}</p>
      )}
      {lobbying.busy ? (
        <>
          <p role="note" className="text-[13px] text-bone">{busyNote(lobbying.busy, terms, plain)}</p>
          <ReadAgain bill={bill} congress={congress} />
        </>
      ) : (
        <p className={NOTE}>{coverage}</p>
      )}
      {lobbying.noQuarter > 0 ? (
        <p className={NOTE}>{`${forms(lobbying.noQuarter)} ${lobbying.noQuarter === 1 ? "names no quarter and is" : "name no quarter and are"} not in the bars.`}</p>
      ) : null}
      <p className={NOTE}>{plain ? "Counts and dates only. A form that names the bill says the firm lobbied on it." : "Counts and dates only; each filing lists the bill as an issue lobbied on."}</p>
    </figure>
  );
}
