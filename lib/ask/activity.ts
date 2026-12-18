// The working view's events (Task 29), read off the agent's own stream: each tool call as it starts and ends, with its source
// and a real count from its result, and each model step. Text and reasoning never pass through here.
import type { SourceName } from "../sources/result";
import type { Activity, ActivityState, ActivityStep } from "../stream/events";
import { BILL_TYPES, billLabel, type BillRef } from "@/lib/sources/lda";

type Ev = { readonly type: string; readonly data?: unknown };

const SOURCE: Partial<Record<ActivityStep, SourceName>> = { search_lobbying: "lda", get_filing: "lda", get_bill: "congress", get_committee_money: "fec", get_member: "legislators" };
const TOOLS = new Set<ActivityStep>(["search_lobbying", "get_filing", "get_bill", "get_links", "run_hunts", "get_member", "get_committee_money", "get_lead"]);
const SOURCES = new Set<string>(["lda", "fec", "congress", "senate", "legislators"]);

/** "S. 1367" from get_bill's input, only when every part has the shape the tool's schema allows. */
function billDetail(input: unknown): string | undefined {
  const i = (input ?? {}) as { type?: unknown; number?: unknown };
  const type = typeof i.type === "string" ? (BILL_TYPES as readonly string[]).find((t) => t === i.type) : undefined;
  return type && Number.isInteger(i.number) ? billLabel({ type: type as BillRef["type"], number: i.number as number }) : undefined;
}

type Hunted = { hunted?: unknown; notInCache?: unknown };
type Output = Hunted & { status?: unknown; source?: unknown; records?: unknown; total?: unknown; ranked?: unknown; links?: unknown; leadCount?: unknown; truncated?: unknown; busy?: unknown; posted?: unknown; hunts?: Hunted & { status?: unknown; leadCount?: unknown } };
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
    if (e.type === "call.settled") {
      const id = String(d.callId);
      const call = calls.get(id);
      if (!call) return [];
      const o = (d.output ?? {}) as Output;
      const state = settledState(d.outcome, o.status);
      const source = typeof o.source === "string" && SOURCES.has(o.source) ? (o.source as SourceName) : SOURCE[call.step];
      const done = state === "done";
      const extra = done && call.step === "search_lobbying" ? { ...(o.truncated === true ? { truncated: true as const } : {}), ...(o.busy === true ? { busy: true as const, ...postedOf(o.posted) } : {}), ...rankedOf(o.ranked) } : done && call.step === "run_hunts" ? coverage(o, givenToRunHunts(o)) : {};
      const out: Activity[] = [tidy({ id, step: call.step, state, source, count: done ? countOf(call.step, o) : undefined, detail: call.detail, ...extra })];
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

/** A ranked bill search's clients as map ids, and how many clients there were; nothing unless every part has its shape. */
function rankedOf(r: unknown): { ranked?: { ids: string[]; clients: number } } {
  const x = r as { clients?: unknown; top?: unknown } | null;
  if (!x || !isCount(x.clients) || !Array.isArray(x.top)) return {};
  const ids = x.top.map((c: { client?: { id?: unknown } }) => c?.client?.id);
  return ids.length > 0 && ids.every((id) => Number.isInteger(id)) ? { ranked: { ids: ids.map((id) => `client:${id as number}`), clients: x.clients } } : {};
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The tool's posting window, kept only when both ends are days (the output is the tool's, but checked like any input). */
function postedOf(p: unknown): { posted?: { from: string; to: string } } {
  const w = p as { from?: unknown; to?: unknown } | null;
  return w && typeof w.from === "string" && typeof w.to === "string" && DAY.test(w.from) && DAY.test(w.to) ? { posted: { from: w.from, to: w.to } } : {};
}
