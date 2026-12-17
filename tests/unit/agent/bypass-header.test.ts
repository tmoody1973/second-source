import { describe, expect, it } from "vitest";
import { bypassHeader } from "@/lib/ask/eve-session";

const OWN = "second-source-abc123-team.vercel.app";
const env = (extra: Record<string, string | undefined>) => ({ VERCEL_URL: OWN, ...extra });

describe("bypassHeader", () => {
  it("sends nothing when the secret is not set", () => {
    expect(bypassHeader(`https://${OWN}`, env({}))).toEqual({});
  });

  it("sends nothing to a host other than this deployment's own", () => {
    expect(bypassHeader("https://evil.example.com", env({ VERCEL_AUTOMATION_BYPASS_SECRET: "s" }))).toEqual({});
  });

  it("sends nothing when the server env names no host of its own", () => {
    expect(bypassHeader(`https://${OWN}`, { VERCEL_AUTOMATION_BYPASS_SECRET: "s" })).toEqual({});
  });

  it("sends nothing over plain http or to a bad origin", () => {
    expect(bypassHeader(`http://${OWN}`, env({ VERCEL_AUTOMATION_BYPASS_SECRET: "s" }))).toEqual({});
    expect(bypassHeader("not a url", env({ VERCEL_AUTOMATION_BYPASS_SECRET: "s" }))).toEqual({});
  });

  it("sends the header to this deployment's own host", () => {
    expect(bypassHeader(`https://${OWN}`, env({ VERCEL_AUTOMATION_BYPASS_SECRET: "s" }))).toEqual({ "x-vercel-protection-bypass": "s" });
  });
});
