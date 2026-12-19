// "Has this been reported?" (Task 26): one news search, server-side. Provider order: MONID_API_KEY → Exa through Monid
// (provider exa, /search, type lite); else EXA_API_KEY → Exa direct (https://exa.ai/docs/reference/search). Results are web
// results: never a record, never a solid line, never in a model prompt (rule 2). Only http(s) links are kept.
import { monidRun, type HttpDeps } from "./monid";

/** `resultSecret` (WEB_RESULT_SECRET) signs web result ids (lib/web/ids.ts); never the Monid key (security review minor 3). */
export type WebEnv = { monidKey?: string; exaKey?: string; resultSecret?: string };
export type ToolName = "Exa" | "TinyFish" | "Firecrawl" | "Crawl4AI";
/** What actually ran, for the footer: the tool, whether Monid served it, wall time, and the cost the service returned. */
export type Ran = { tool: ToolName; viaMonid: boolean; ms: number; costUsd: number | null; ok: boolean };
export type WebHit = { title: string; url: string; domain: string; date: string | null };
export type NewsSearch = { status: "ok"; hits: WebHit[]; ran: Ran } | { status: "none"; ran: Ran } | { status: "could_not_check"; ran: Ran | null };

const TIMEOUT_MS = 20_000;
const NUM_RESULTS = 5;
const set = (v: string | undefined): v is string => typeof v === "string" && v.trim() !== "";

/** `said`: "What is <member> saying about this bill?" (lib/web/member.ts) runs through Monid only. `check` also needs the id secret. */
export const webCaps = (env: WebEnv) => ({ search: set(env.monidKey) || set(env.exaKey), check: set(env.monidKey) && set(env.resultSecret), said: set(env.monidKey) });

/** The query, from the name the records give the node (a bill: its number and title). Exa asks for a description of the page wanted. */
export const newsQuery = (name: string, bill = false): string => `News article reporting on lobbying ${bill ? "on" : "by"} ${name}`;

export function httpUrl(raw: unknown): URL | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}

const dayOf = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/** null when the answer has no results array: that is a broken answer, not zero results (rule 5). */
export function hitsOf(output: unknown): WebHit[] | null {
  const results = (output as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) return null;
  return results.flatMap((r: { title?: unknown; url?: unknown; publishedDate?: unknown }) => {
    const u = httpUrl(r?.url);
    if (!u) return [];
    const domain = u.hostname.replace(/^www\./, "");
    return [{ title: typeof r.title === "string" && r.title.trim() ? r.title.trim() : domain, url: u.href, domain, date: dayOf(r.publishedDate) }];
  });
}

const settle = (hits: WebHit[] | null, ran: Ran): NewsSearch =>
  hits === null ? { status: "could_not_check", ran: { ...ran, ok: false } } : hits.length > 0 ? { status: "ok", hits, ran } : { status: "none", ran };

async function exaDirect(query: string, key: string, deps: HttpDeps): Promise<NewsSearch> {
  const { fetchImpl = fetch, now = () => performance.now() } = deps;
  const t0 = now();
  const ran = (ok: boolean, costUsd: number | null = null): Ran => ({ tool: "Exa", viaMonid: false, ms: Math.round(now() - t0), costUsd, ok });
  try {
    const res = await fetchImpl("https://api.exa.ai/search", {
      method: "POST",
      headers: { "x-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ query, type: "lite", numResults: NUM_RESULTS, category: "news" }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { status: "could_not_check", ran: ran(false) };
    const body = (await res.json()) as { costDollars?: { total?: unknown } };
    const cost = typeof body.costDollars?.total === "number" ? body.costDollars.total : null;
    return settle(hitsOf(body), ran(true, cost));
  } catch {
    return { status: "could_not_check", ran: ran(false) };
  }
}

export async function searchNews(query: string, env: WebEnv, deps: HttpDeps = {}): Promise<NewsSearch> {
  if (set(env.monidKey)) {
    const r = await monidRun(env.monidKey, "exa", "/search", { query, type: "lite", numResults: NUM_RESULTS, category: "news" }, { ...deps, timeoutMs: TIMEOUT_MS });
    const ran: Ran = { tool: "Exa", viaMonid: true, ms: r.ms, costUsd: r.ok ? r.costUsd : null, ok: r.ok };
    return r.ok ? settle(hitsOf(r.output), ran) : { status: "could_not_check", ran };
  }
  if (set(env.exaKey)) return exaDirect(query, env.exaKey, deps);
  return { status: "could_not_check", ran: null };
}
