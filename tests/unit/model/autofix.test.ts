import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OpenUIError } from "@openuidev/lang-core";
import { repair } from "@/lib/model/autofix";

const KEY = "test-thesys-key-0123456789";
const ERRORS: OpenUIError[] = [];

function fakeFetch(reply: { status?: number; json?: unknown; text?: string }) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const body = reply.text ?? JSON.stringify(reply.json ?? {});
    return new Response(body, { status: reply.status ?? 200 });
  }) as typeof fetch;
  return { impl, calls };
}
const fixed = (content: string, status = "fixed") => ({ json: { choices: [{ message: { content } }], fix_summary: { status } } });

beforeEach(() => vi.stubEnv("THESYS_API_KEY", KEY));
afterEach(() => vi.unstubAllEnvs());

describe("repair", () => {
  it("posts the question and the broken reply to Autofix and returns the fixed text", async () => {
    const f = fakeFetch(fixed("FIXED"));
    const out = await repair({ question: "Who lobbied?", broken: "BROKEN", errors: ERRORS, fetchImpl: f.impl });
    expect(out).toBe("FIXED");
    expect(f.calls[0]?.url).toBe("https://api.thesys.dev/v1/autofix");
    expect((f.calls[0]?.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(String(f.calls[0]?.init.body));
    expect(body.model).toBe("openui/autofix");
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(["system", "user", "assistant"]);
    expect(body.messages[1].content).toBe("Who lobbied?");
    expect(body.messages[2].content).toBe("BROKEN");
  });

  it("cuts a 20,000-character question so the context before the generation is under 8,000 characters", async () => {
    const f = fakeFetch(fixed("FIXED"));
    const question = 'Q "quoted" \n'.repeat(2000); // 24,000 chars, and every quote and newline grows when escaped
    await repair({ question, broken: "B".repeat(30_000), errors: ERRORS, fetchImpl: f.impl });
    const body = JSON.parse(String(f.calls[0]?.init.body));
    // Autofix counts the context between the library turn and the generation (Phase 0 A11); the library turn is not counted.
    const context = JSON.stringify(body.messages.slice(1, -1));
    expect(context.length).toBeLessThan(8000);
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[1].content.length).toBeGreaterThan(0);
    expect(body.messages[1].content.length).toBeLessThan(question.length);
    expect(question.startsWith(body.messages[1].content)).toBe(true);
    expect(body.messages[2].content).toHaveLength(30_000); // the generation itself is never trimmed
  });

  it("leaves a short question untouched and sends no record ids (there is no records argument)", async () => {
    const f = fakeFetch(fixed("FIXED"));
    await repair({ question: "Who lobbied on AI bills?", broken: "B", errors: ERRORS, fetchImpl: f.impl });
    const raw = String(f.calls[0]?.init.body);
    expect(JSON.parse(raw).messages[1].content).toBe("Who lobbied on AI bills?");
    expect(raw).not.toMatch(/lda:|fec:/);
  });

  it("returns an already-valid reply unchanged", async () => {
    const f = fakeFetch(fixed("SAME", "already_valid"));
    expect(await repair({ question: "q", broken: "SAME", errors: ERRORS, fetchImpl: f.impl })).toBe("SAME");
  });

  it("throws when Autofix says it could not fix the reply", async () => {
    const f = fakeFetch(fixed("STILL BROKEN", "fix_failed"));
    await expect(repair({ question: "q", broken: "b", errors: ERRORS, fetchImpl: f.impl })).rejects.toThrow(/Autofix could not repair/);
  });

  it("throws when a 200 answer has no content", async () => {
    const f = fakeFetch({ json: { choices: [] } });
    await expect(repair({ question: "q", broken: "b", errors: ERRORS, fetchImpl: f.impl })).rejects.toThrow(/Autofix/);
  });

  it.each([400, 429, 500])("a %i names Autofix and the status and never the key", async (status) => {
    const f = fakeFetch({ status, text: `nope Bearer ${KEY}` });
    const err = await repair({ question: "q", broken: "b", errors: ERRORS, fetchImpl: f.impl }).catch((e: Error) => e);
    const text = `${(err as Error).message} ${(err as Error).stack}`;
    expect(text).toContain("Autofix");
    expect(text).toContain(String(status));
    expect(text).not.toContain(KEY);
    expect(text).not.toContain("Bearer");
  });

  it("names the variable, not a value, when the key is missing", async () => {
    vi.stubEnv("THESYS_API_KEY", "");
    const f = fakeFetch(fixed("x"));
    await expect(repair({ question: "q", broken: "b", errors: ERRORS, fetchImpl: f.impl })).rejects.toThrow("THESYS_API_KEY is not set");
    expect(f.calls).toHaveLength(0);
  });
});
