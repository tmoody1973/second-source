// Monid's HTTP API (https://monid.ai/docs/api/run, read 2026-12-17): POST /v1/run {provider, endpoint, input} with a Bearer key.
// A sync run answers 200 with status COMPLETED; an async one answers 202 READY and is polled at GET /v1/runs/{runId} until a
// terminal status. A COMPLETED run can still carry a provider error in providerResponse.httpStatus. Server-side only: the key
// never leaves the server and is never logged.
const BASE = "https://api.monid.ai";
const TERMINAL = new Set(["COMPLETED", "FAILED", "BLOCKED", "STOPPED", "TIMED_OUT"]);
const POLL_MS = 1000;

export type HttpDeps = { fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>; now?: () => number };
export type RunResult = { ok: true; output: unknown; costUsd: number | null; ms: number } | { ok: false; reason: "timeout" | "failed"; ms: number };

type RunBody = {
  runId?: string;
  status?: string;
  output?: unknown;
  providerResponse?: { httpStatus?: number };
  billing?: { reportedCost?: { value?: unknown; unit?: unknown } };
  cost?: { value?: unknown };
};

/** What the run cost, only as Monid reported it (billing.reportedCost in micro-dollars, or cost); null when it reported none. */
export function costOf(body: RunBody): number | null {
  const rc = body.billing?.reportedCost;
  if (rc && typeof rc.value === "number" && rc.unit === "MICRO_DOLLAR") return rc.value / 1e6;
  if (typeof body.cost?.value === "number") return body.cost.value;
  return null;
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function request(f: typeof fetch, url: string, init: RequestInit, msLeft: number): Promise<Response | "timeout" | "network"> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), Math.max(1, msLeft));
  try {
    return await f(url, { ...init, signal: ctl.signal });
  } catch (e) {
    return ctl.signal.aborted || (e instanceof Error && e.name === "AbortError") ? "timeout" : "network";
  } finally {
    clearTimeout(timer);
  }
}

export async function monidRun(key: string, provider: string, endpoint: string, input: unknown, opts: HttpDeps & { timeoutMs: number }): Promise<RunResult> {
  const { fetchImpl = fetch, sleep = realSleep, now = () => performance.now(), timeoutMs } = opts;
  const t0 = now();
  const left = () => timeoutMs - (now() - t0);
  type Settled = { ok: true; output: unknown; costUsd: number | null } | { ok: false; reason: "timeout" | "failed" };
  const done = (r: Settled): RunResult => ({ ...r, ms: Math.round(now() - t0) });
  const headers = { authorization: `Bearer ${key}` };
  let res = await request(fetchImpl, `${BASE}/v1/run`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ provider, endpoint, input }) }, left());
  for (;;) {
    if (res === "timeout") return done({ ok: false, reason: "timeout" });
    if (res === "network") return done({ ok: false, reason: "failed" });
    if (res.status === 408) return done({ ok: false, reason: "timeout" });
    if (res.status !== 200 && res.status !== 202) return done({ ok: false, reason: "failed" });
    const body = (await res.json().catch(() => null)) as RunBody | null;
    if (!body || typeof body.status !== "string") return done({ ok: false, reason: "failed" });
    if (TERMINAL.has(body.status)) {
      const http = body.providerResponse?.httpStatus;
      const fine = body.status === "COMPLETED" && (http === undefined || (http >= 200 && http < 300));
      if (!fine) return done({ ok: false, reason: body.status === "TIMED_OUT" ? "timeout" : "failed" });
      return done({ ok: true, output: body.output ?? null, costUsd: costOf(body) });
    }
    if (!body.runId || left() <= POLL_MS) return done({ ok: false, reason: "timeout" });
    await sleep(POLL_MS);
    res = await request(fetchImpl, `${BASE}/v1/runs/${encodeURIComponent(body.runId)}`, { headers }, left());
  }
}
