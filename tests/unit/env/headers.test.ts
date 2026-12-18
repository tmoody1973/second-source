// Fix wave 1 (security review M9): every response carries the security headers, through eve's config wrapper too.
import { describe, expect, it } from "vitest";
import config from "../../../next.config";

describe("next.config headers", () => {
  it("sends nosniff, a strict referrer, no framing and a closed permissions policy on every path", async () => {
    type Rules = { source: string; headers: { key: string; value: string }[] }[];
    const resolved = (await (config as unknown as (phase: string, ctx: object) => Promise<{ headers?: () => Promise<Rules> }>)("phase-production-build", { defaultConfig: {} }));
    const rules = await resolved.headers?.();
    const all = rules?.find((r) => r.source === "/:path*")?.headers ?? [];
    expect(Object.fromEntries(all.map((h) => [h.key, h.value]))).toMatchObject({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
      "Permissions-Policy": expect.stringContaining("camera=()"),
    });
  });
});
