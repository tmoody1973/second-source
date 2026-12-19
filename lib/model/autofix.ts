// Repairs one broken OpenUI reply (decision 004). Request shape from scripts/phase0/mdl/autofix.mjs; docs checked:
// /thesysdev/openui autofix.mdx (system turn from generateSystemPrompt({ cloud: true, library }), generation last as an assistant turn).
import { generateSystemPrompt, type Library, type OpenUIError } from "@openuidev/lang-core";
import { libraryForPrompt } from "@/lib/openui/prompt-library";

const URL = "https://api.thesys.dev/v1/autofix";
const MODEL = "openui/autofix";
const TIMEOUT_MS = 60_000;
/**
 * Autofix refuses more than 8,000 characters of context between the library turn and the generation (Phase 0 A11: HTTP 400 at 21,787;
 * 200 at 69 with the full library turn, so the library turn is not counted). The question is measured JSON-escaped, which is the stricter way.
 */
const LIMIT = 8000;
const MARGIN = 100;

export type RepairRequest = {
  question: string;
  broken: string;
  /** What the app's parser found. Autofix re-parses the reply itself, so these are not sent; they stay in the type for callers and logs. */
  errors: readonly OpenUIError[];
  /** The library the reply was written against. Defaults to the reporter's full screen. */
  library?: Library;
  fetchImpl?: typeof fetch;
};

type Turn = { role: "system" | "user" | "assistant"; content: string };

/** The question cut so its JSON-escaped form is under LIMIT (data rule 9: the question only, never the records). */
function fitQuestion(question: string): string {
  let q = question;
  for (let over = JSON.stringify(q).length - (LIMIT - MARGIN); over >= 0 && q.length > 0; over = JSON.stringify(q).length - (LIMIT - MARGIN)) {
    q = q.slice(0, Math.max(0, q.length - over - 1));
  }
  return q;
}

export async function repair(req: RepairRequest): Promise<string> {
  const key = process.env.THESYS_API_KEY;
  if (!key) throw new Error("THESYS_API_KEY is not set");
  const library = req.library ?? libraryForPrompt("reporter", "full");
  const spec = { ...library.toSpec(), schema: library.toJSONSchema() };
  const system: Turn = { role: "system", content: generateSystemPrompt({ cloud: true, library: spec }) };
  const messages: Turn[] = [system, { role: "user", content: fitQuestion(req.question) }, { role: "assistant", content: req.broken }];
  let res: Response;
  try {
    res = await (req.fetchImpl ?? fetch)(URL, {
      method: "POST",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODEL, messages }),
    });
  } catch {
    throw new Error("Autofix request failed before a response");
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`Autofix returned ${res.status}`);
  }
  const json = (await res.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[]; fix_summary?: { status?: string } } | null;
  if (json?.fix_summary?.status === "fix_failed") throw new Error("Autofix could not repair the reply");
  const content = json?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content === "") throw new Error("Autofix returned no repaired reply");
  return content;
}
