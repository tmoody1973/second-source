// Fix wave 1 (security review M4): a query string on a share's preview picture would skip the CDN cache and draw the picture again
// on every request. The route sends it to the plain address first, before any database read or drawing.
import { describe, expect, it } from "vitest";
import { withoutQuery } from "@/lib/share/canonical";

describe("withoutQuery", () => {
  it("a preview address with a query string is redirected to the same address without it", () => {
    const res = withoutQuery(new Request("https://second-source.example/s/abc123/preview.png?x=1&y=2"));
    expect(res?.status).toBe(308);
    expect(res?.headers.get("location")).toBe("https://second-source.example/s/abc123/preview.png");
  });
  it("the plain address is drawn: null, so the route goes on", () => {
    expect(withoutQuery(new Request("https://second-source.example/s/abc123/preview.png"))).toBeNull();
    expect(withoutQuery(new Request("https://second-source.example/s/abc123/preview.png?"))).toBeNull();
  });
});
