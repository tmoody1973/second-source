// Quality review test 10: the preview picture's route, not only its pure layout. A bad id is 404, a picture is kept 5 minutes,
// and an empty map draws (the count line says it once).
import { beforeEach, describe, expect, it, vi } from "vitest";

const share = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/lib/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/share/store", () => ({ readShare: async () => share.value }));

const { GET } = await import("@/app/s/[id]/preview.png/route");
const call = (id: string) => GET(new Request(`http://localhost/s/${id}/preview.png`), { params: Promise.resolve({ id }) });

describe("GET /s/<id>/preview.png", () => {
  beforeEach(() => void (share.value = null));

  it("a link that is not saved is 404", async () => {
    expect((await call("nope")).status).toBe(404);
  });

  it("an empty saved map draws a picture, kept for 5 minutes", async () => {
    share.value = { savedAt: "2026-12-18T02:00:00.000Z", snapshot: { question: "Who lobbied on the NO FAKES Act and its House companion bill, and which firms filed reports for the record labels, the studios and the unions?", bill: { label: "S. 1367", title: "NO FAKES Act of 2025" }, segments: [] } };
    const res = await call("w_mBJMROWYKI49Ht_E-bOw");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    const png = new Uint8Array(await res.arrayBuffer());
    expect(png.byteLength).toBeGreaterThan(1000);
    if (process.env.PREVIEW_OUT) (await import("node:fs")).writeFileSync(process.env.PREVIEW_OUT, png);
  }, 30_000);
});
