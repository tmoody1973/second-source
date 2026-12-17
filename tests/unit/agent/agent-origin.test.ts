// Final review, Minor 5: the route sent x-internal-token to the origin taken from the request's Host. Behind a proxy that passes a
// client's Host through, that origin is the client's. The token now goes only to an origin the server's own env names, or loopback.
import { describe, expect, it } from "vitest";
import { agentOrigin } from "@/lib/ask/eve-session";

describe("agentOrigin: where the internal token may be sent", () => {
  it("on Vercel, this deployment's own URL, whatever Host the request carried", () => {
    expect(agentOrigin("https://evil.example.com/api/ask", { VERCEL_URL: "second-source-abc.vercel.app" })).toBe("https://second-source-abc.vercel.app");
  });
  it("EVE_AGENT_ORIGIN, when set, wins", () => {
    expect(agentOrigin("https://evil.example.com/api/ask", { EVE_AGENT_ORIGIN: "http://127.0.0.1:4291", VERCEL_URL: "x.vercel.app" })).toBe("http://127.0.0.1:4291");
  });
  it("off Vercel with nothing set, the request's origin only when it is loopback", () => {
    expect(agentOrigin("http://localhost:3231/api/ask", {})).toBe("http://localhost:3231");
    expect(agentOrigin("http://127.0.0.1:3231/api/ask", {})).toBe("http://127.0.0.1:3231");
    expect(agentOrigin("https://evil.example.com/api/ask", {})).toBeNull();
  });
  it("a configured origin that is not a URL is refused", () => {
    expect(agentOrigin("http://localhost:3231/api/ask", { EVE_AGENT_ORIGIN: "not a url" })).toBeNull();
  });
});
