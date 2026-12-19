// Reads one news article for "Check against the filings": TinyFish /free/fetch through Monid, and on failure once through
// Firecrawl /scrape (schemas from `monid inspect`, 2026-12-17). The text is untrusted: it goes to the comparison code only,
// never into a model prompt. TinyFish can answer 200 with the URL in errors[], or with a different page (a bot check), so both
// count as a failure.
import { monidRun, type HttpDeps } from "./monid";
import { httpUrl, type Ran } from "./search";

export type ArticleText = { status: "ok"; text: string; ran: Ran[] } | { status: "unreadable"; ran: Ran[] };

const TIMEOUT_MS = 40_000;
const MIN_CHARS = 200; // less is a shell, a sign-in wall or an empty render, not an article
const MAX_CHARS = 200_000;
const BOT_PAGE = /robot or human|access denied|just a moment|are you a robot|captcha|attention required/i;

type TinyFishOut = { results?: { url?: string; final_url?: string; title?: string; text?: string }[]; errors?: { url?: string }[] };
type FirecrawlOut = { success?: boolean; data?: { markdown?: string; metadata?: { statusCode?: number } } };

function fromTinyFish(output: unknown, asked: URL): string | null {
  const o = output as TinyFishOut | null;
  if ((o?.errors ?? []).length > 0) return null;
  const r = o?.results?.[0];
  const final = httpUrl(r?.final_url ?? r?.url);
  if (!r || !final || final.hostname !== asked.hostname || /\/blocked\b/.test(final.pathname) || BOT_PAGE.test(r.title ?? "")) return null;
  return typeof r.text === "string" && r.text.trim().length >= MIN_CHARS ? r.text : null;
}

function fromFirecrawl(output: unknown): string | null {
  const o = output as FirecrawlOut | null;
  if (o?.success === false || (o?.data?.metadata?.statusCode ?? 200) >= 400) return null;
  const md = o?.data?.markdown;
  return typeof md === "string" && md.trim().length >= MIN_CHARS ? md : null;
}

export async function readArticle(url: string, monidKey: string, deps: HttpDeps = {}): Promise<ArticleText> {
  const asked = httpUrl(url);
  if (!asked) return { status: "unreadable", ran: [] };
  const ran: Ran[] = [];
  const tries = [
    { tool: "TinyFish" as const, provider: "tinyfish", endpoint: "/free/fetch", input: { urls: [asked.href] }, read: (o: unknown) => fromTinyFish(o, asked) },
    { tool: "Firecrawl" as const, provider: "firecrawl", endpoint: "/scrape", input: { url: asked.href, formats: ["markdown"], onlyMainContent: true }, read: fromFirecrawl },
  ];
  for (const t of tries) {
    const r = await monidRun(monidKey, t.provider, t.endpoint, t.input, { ...deps, timeoutMs: TIMEOUT_MS });
    const text = r.ok ? t.read(r.output) : null;
    ran.push({ tool: t.tool, viaMonid: true, ms: r.ms, costUsd: r.ok ? r.costUsd : null, ok: text !== null });
    if (text !== null) return { status: "ok", text: text.slice(0, MAX_CHARS), ran };
  }
  return { status: "unreadable", ran };
}
