// Fix wave 1 (security review I2): every POST and DELETE route refuses a cross-site request, so a page elsewhere cannot spend from
// its visitors' networks. One guard in proxy.ts, matched on /api/* and /presenter.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config, proxy } from "@/proxy";
import { crossSiteRefusal } from "@/lib/http/same-origin";

afterEach(() => vi.unstubAllEnvs());

/** Every route file under app/ that answers POST or DELETE, as a URL path ([id] and [name] filled with a sample). */
function writeRoutes(): { path: string; methods: string[] }[] {
  const out: { path: string; methods: string[] }[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/^route\.tsx?$/.test(e.name)) {
        const src = readFileSync(p, "utf8");
        const methods = ["POST", "DELETE", "PUT", "PATCH"].filter((m) => new RegExp(`export (async )?function ${m}\\b`).test(src));
        if (methods.length > 0) out.push({ path: `/${relative("app", dir).replace(/\[[^\]]+\]/g, "x1")}`, methods });
      }
    }
  };
  walk("app");
  return out;
}

const ROUTES = writeRoutes();
const at = (path: string, method: string, headers: Record<string, string>) => new NextRequest(`https://second-source.example${path}`, { method, headers, ...(method === "POST" ? { body: "{}" } : {}) });

describe("the same-origin guard on every route that writes", () => {
  it("finds the app's write routes", () => {
    expect(ROUTES.map((r) => r.path).sort()).toEqual(
      ["/api/ask", "/api/bills/card", "/api/bills/resolve", "/api/learn/bill", "/api/learn/topic", "/api/share", "/api/share/x1", "/api/tap", "/api/tools/x1", "/presenter"].sort(),
    );
  });

  it.each(ROUTES)("$path is matched by proxy.ts", ({ path }) => {
    expect(unstable_doesMiddlewareMatch({ config, url: path })).toBe(true);
  });

  it.each(ROUTES)("$path refuses a cross-site plain-text request with a clear 403", async ({ path, methods }) => {
    for (const m of methods) {
      const res = proxy(at(path, m, { origin: "https://evil.example", "sec-fetch-site": "cross-site", "content-type": "text/plain" }));
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: expect.stringMatching(/did not come from Second Source/) });
    }
  });

  it.each(ROUTES.filter((r) => r.path.startsWith("/api/")))("$path lets the app's own JSON request through", ({ path, methods }) => {
    for (const m of methods) {
      const res = proxy(at(path, m, { origin: "https://second-source.example", "sec-fetch-site": "same-origin", "content-type": "application/json" }));
      expect(res.headers.get("x-middleware-next")).toBe("1");
    }
  });
});

describe("crossSiteRefusal", () => {
  const req = (headers: Record<string, string>, method = "POST", url = "https://second-source.example/api/ask") => new Request(url, { method, headers, ...(method === "POST" ? { body: "{}" } : {}) });
  const JSON_CT = { "content-type": "application/json" };

  it("refuses a same-origin request that is not JSON: only JSON forces a browser's preflight", () => {
    expect(crossSiteRefusal(req({ origin: "https://second-source.example", "sec-fetch-site": "same-origin", "content-type": "text/plain" }))?.status).toBe(403);
    expect(crossSiteRefusal(req({ "sec-fetch-site": "same-origin" }))?.status).toBe(403);
    expect(crossSiteRefusal(req({ "sec-fetch-site": "same-origin", "content-type": "application/json; charset=utf-8" }))).toBeNull();
  });

  it("refuses another site, a sibling subdomain, or an opaque origin, by Sec-Fetch-Site or Origin", () => {
    expect(crossSiteRefusal(req({ ...JSON_CT, "sec-fetch-site": "same-site" }))?.status).toBe(403);
    expect(crossSiteRefusal(req({ ...JSON_CT, origin: "https://evil.example" }))?.status).toBe(403);
    expect(crossSiteRefusal(req({ ...JSON_CT, origin: "null" }))?.status).toBe(403);
    expect(crossSiteRefusal(req({ ...JSON_CT, origin: "https://preview.second-source.example" }))?.status).toBe(403);
  });

  it("lets through a request with neither header: not a browser, so not a cross-site request (curl is capped as itself)", () => {
    expect(crossSiteRefusal(req(JSON_CT))).toBeNull();
  });

  it("knows the deployment's own Vercel hosts", () => {
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "second-source.vercel.app");
    expect(crossSiteRefusal(req({ ...JSON_CT, origin: "https://second-source.vercel.app" }, "POST", "https://internal.example/api/ask"))).toBeNull();
  });

  it("in development, any localhost page; in production, only the request's own origin", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(crossSiteRefusal(req({ ...JSON_CT, origin: "http://localhost:3231" }, "POST", "http://127.0.0.1:4000/api/ask"))).toBeNull();
    vi.stubEnv("NODE_ENV", "production");
    expect(crossSiteRefusal(req({ ...JSON_CT, origin: "http://localhost:3231" }, "POST", "http://127.0.0.1:4000/api/ask"))?.status).toBe(403);
    expect(crossSiteRefusal(req({ ...JSON_CT, origin: "http://localhost:3231" }, "POST", "http://localhost:3231/api/ask"))).toBeNull();
  });

  it("the presenter's form posts as a form, from the app's own page only", () => {
    const form = { "content-type": "application/x-www-form-urlencoded" };
    const url = "https://second-source.example/presenter";
    expect(crossSiteRefusal(req({ ...form, origin: "https://second-source.example", "sec-fetch-site": "same-origin" }, "POST", url), { form: true })).toBeNull();
    expect(crossSiteRefusal(req({ ...form, origin: "https://evil.example", "sec-fetch-site": "cross-site" }, "POST", url), { form: true })?.status).toBe(403);
    expect(crossSiteRefusal(req({ ...form, origin: "https://second-source.example" }))?.status).toBe(403); // a form is never JSON
  });

  it("does not look at reads", () => {
    expect(crossSiteRefusal(req({ origin: "https://evil.example" }, "GET"))).toBeNull();
  });
});
