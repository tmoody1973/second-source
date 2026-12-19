// The working view's events (Task 29), read off the agent's own stream: each tool call as it starts and ends, with its source
// and a real count from its result, and each model step. Text and reasoning never pass through here.
import type { SourceName } from "../sources/result";
import type { Activity, ActivityState, ActivityStep } from "../stream/events";
import { BILL_TYPES, billLabel, type BillRef } from "@/lib/sources/lda";
import type { MapRecord } from "@/lib/bill/rank";

type Ev = { readonly type: string; readonly data?: unknown };

const SOURCE: Partial<Record<ActivityStep, SourceName>> = { search_lobbying: "lda", get_filing: "lda", get_bill: "congress", get_committee_money: "fec", get_member: "legislators" };
const TOOLS = new Set<ActivityStep>(["search_lobbying", "get_filing", "get_bill", "get_links", "run_hunts", "get_member", "get_committee_money", "get_lead"]);
const SOURCES = new Set<string>(["lda", "fec", "congress", "senate", "legislators"]);
const CAUSES = new Set<string>(["rate_limited", "timeout", "server_error", "bad_request"]);

/** "S. 1367" from get_bill's input, only when every part has the shape the tool's schema allows. */
function billDetail(input: unknown): string | undefined {
  const i = (input ?? {}) as { type?: unknown; number?: unknown };
  const type = typeof i.type === "string" ? (BILL_TYPES as readonly string[]).find((t) => t === i.type) : undefined;
  return type && Number.isInteger(i.number) ? billLabel({ type: type as BillRef["type"], number: i.number as number }) : undefined;
}

type Hunted = { hunted?: unknown; notInCache?: unknown };
type Output = Hunted & { reason?: unknown; status?: unknown; source?: unknown; records?: unknown; total?: unknown; ranked?: unknown; links?: unknown; leadCount?: unknown; truncated?: unknown; busy?: unknown; posted?: unknown; hunts?: Hunted & { status?: unknown; leadCount?: unknown } };
const isCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;

function settledState(outcome: unknown, status: unknown): ActivityState {
  if (outcome !== "completed") return "failed";
  if (status === "none") return "none";
  if (status === "could_not_check") return "could_not_check";
  return status === "ok" ? "done" : "failed";
}

function countOf(step: ActivityStep, o: Output): number | undefined {
  if (step === "get_links") return Array.isArray(o.links) ? o.links.length : undefined;
  if (step === "run_hunts") return isCount(o.leadCount) ? o.leadCount : undefined;
  if (step === "search_lobbying" && isCount(o.total)) return o.total; // a ranked bill search: every form read, not the forms sent
  return Array.isArray(o.records) ? o.records.length : undefined;
}

/** How many filings a hunt ran over, of those it was given: only real counts from its result. */
function coverage(h: Hunted, given: number | undefined): Pick<Activity, "hunted" | "of"> {
  return isCount(h.hunted) && isCount(given) ? { hunted: h.hunted, of: given } : {};
}
const givenToRunHunts = (o: Output) => (isCount(o.hunted) && Array.isArray(o.notInCache) ? o.hunted + o.notInCache.length : undefined);

const tidy = (a: Activity): Activity => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)) as Activity;

/** One tracker per agent turn: give it each event, get back the activity that event means (often none). */
export function activityTracker(): (e: Ev) => Activity[] {
  const calls = new Map<string, { step: ActivityStep; detail?: string }>();
  let models = 0;
  let open: string | null = null; // the model step still running: a retried attempt belongs to it
  return (e) => {
    const d = (e.data ?? {}) as Record<string, unknown>;
    if (e.type === "model.started") {
      if (open === null) open = `model:${++models}`;
      return [{ id: open, step: "model", state: "running" }];
    }
    if (e.type === "model.settled") {
      const id = open ?? `model:${models}`;
      open = null;
      return [{ id, step: "model", state: d.outcome === "completed" ? "done" : "failed" }];
    }
    if (e.type === "call.requested") {
      const name = (d.capability as { name?: unknown } | undefined)?.name;
      if (typeof name !== "string" || !TOOLS.has(name as ActivityStep) || d.inputError !== undefined) return [];
      const step = name as ActivityStep;
      const detail = step === "get_bill" ? billDetail(d.input) : undefined;
      calls.set(String(d.callId), { step, detail });
      return [tidy({ id: String(d.callId), step, state: "running", source: SOURCE[step], detail })];
    }
    if (e.type === "call.progress") {
      const call = calls.get(String(d.callId));
      const now = call?.step === "search_lobbying" ? progressOf(d.output) : null;
      return now ? [tidy({ id: String(d.callId), step: "search_lobbying", state: "running", source: "lda", ...now })] : [];
    }
    if (e.type === "call.settled") {
      const id = String(d.callId);
      const call = calls.get(id);
      if (!call) return [];
      const o = (d.output ?? {}) as Output;
      const state = settledState(d.outcome, o.status);
      const source = typeof o.source === "string" && SOURCES.has(o.source) ? (o.source as SourceName) : SOURCE[call.step];
      const done = state === "done";
      const extra = done && call.step === "search_lobbying" ? { ...(o.truncated === true ? { truncated: true as const } : {}), ...(o.busy === true ? { busy: true as const, ...postedOf(o.posted) } : {}), ...rankedOf(o.ranked) } : done && call.step === "run_hunts" ? coverage(o, givenToRunHunts(o)) : {};
      const cause = state === "could_not_check" && typeof o.reason === "string" && CAUSES.has(o.reason) ? (o.reason as Activity["cause"]) : undefined;
      const out: Activity[] = [tidy({ id, step: call.step, state, source, count: done ? countOf(call.step, o) : undefined, detail: call.detail, cause, ...extra })];
      if (call.step === "search_lobbying" && done && o.hunts) {
        const h = o.hunts;
        const ok = h.status === "ok";
        out.push(tidy({ id: `${id}:hunts`, step: "hunts", state: settledState("completed", h.status), count: ok && isCount(h.leadCount) ? h.leadCount : undefined, ...(ok ? coverage(h, Array.isArray(o.records) ? o.records.length : undefined) : {}) }));
      }
      return out;
    }
    return [];
  };
}

/** A search's progress snapshot (lib/agent/progress.ts) as a running row's facts: the filings read so far and lda.gov's wait, each
 *  only when it has its shape; null when neither does. */
function progressOf(o: unknown): Pick<Activity, "count" | "waitSec" | "limited"> | null {
  const p = o as { status?: unknown; read?: unknown; wait?: { asked?: unknown; waitSec?: unknown } } | null;
  if (p?.status !== "progress") return null;
  const wait = p.wait?.asked === true && isCount(p.wait.waitSec) && p.wait.waitSec > 0 ? { waitSec: p.wait.waitSec } : p.wait?.asked === false ? { limited: true as const } : {};
  const out = { ...(isCount(p.read) ? { count: p.read } : {}), ...wait };
  return Object.keys(out).length > 0 ? out : null;
}

/** A ranked bill search's clients as map ids, and how many clients there were; nothing unless every part has its shape. With them,
 *  when every record has its shape too, each record's newest form, outside firm and name family (rulings 3 and 4), and the bill. */
function rankedOf(r: unknown): { ranked?: NonNullable<Activity["ranked"]> } {
  const x = r as { clients?: unknown; top?: unknown; bill?: unknown } | null;
  if (!x || !isCount(x.clients) || !Array.isArray(x.top)) return {};
  const ids = x.top.map((c: { client?: { id?: unknown } }) => c?.client?.id);
  if (ids.length === 0 || !ids.every((id) => Number.isInteger(id))) return {};
  const records = x.top.map(recordOf);
  const b = x.bill as { label?: unknown; title?: unknown } | null | undefined;
  const bill = b && typeof b.label === "string" && (b.title === null || typeof b.title === "string") ? { bill: { label: b.label, title: b.title as string | null } } : {};
  return { ranked: { ids: ids.map((id) => `client:${id as number}`), clients: x.clients, ...(records.every((m) => m !== null) ? { records: records as MapRecord[] } : {}), ...bill } };
}

const party = (p: unknown): { id: number; name: string } | null => {
  const q = p as { id?: unknown; name?: unknown } | null;
  return q && Number.isInteger(q.id) && typeof q.name === "string" ? { id: q.id as number, name: q.name } : null;
};
function recordOf(c: unknown): MapRecord | null {
  const x = c as { client?: unknown; ref?: unknown; newest?: unknown; family?: unknown; firm?: unknown; rank?: unknown; familyForms?: unknown; familyRecords?: unknown; notDrawn?: unknown } | null;
  const client = party(x?.client);
  const firm = x?.firm === null ? null : party(x?.firm);
  if (!x || !client || typeof x.ref !== "string" || !/^lda:[\w-]+$/.test(x.ref) || typeof x.family !== "string") return null;
  if (x.firm !== null && firm === null) return null;
  if (x.newest !== null && !(typeof x.newest === "string" && DAY.test(x.newest))) return null;
  if (!isCount(x.rank) || !isCount(x.familyForms) || !isCount(x.familyRecords) || !isCount(x.notDrawn)) return null;
  return { id: client.id, name: client.name, ref: x.ref as MapRecord["ref"], date: x.newest as string | null, firm, family: x.family, rank: x.rank, familyForms: x.familyForms, familyRecords: x.familyRecords, notDrawn: x.notDrawn };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The tool's posting window, kept only when both ends are days (the output is the tool's, but checked like any input). */
function postedOf(p: unknown): { posted?: { from: string; to: string } } {
  const w = p as { from?: unknown; to?: unknown } | null;
  return w && typeof w.from === "string" && typeof w.to === "string" && DAY.test(w.from) && DAY.test(w.to) ? { posted: { from: w.from, to: w.to } } : {};
}
