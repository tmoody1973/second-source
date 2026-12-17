// The workspace's tool map: run_check carries the investigation the panel belongs to (finding 5), so the server can test
// that this guest owns it. The model never writes the id.
import { afterEach, describe, expect, it, vi } from "vitest";
import { toolsFor } from "@/lib/workspace/tool-provider";

const INV = "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11";
afterEach(() => vi.unstubAllGlobals());

describe("toolsFor", () => {
  it("adds the investigation id to run_check, over anything the caller passed", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await toolsFor(INV).run_check!({ leadId: "l", checkId: "c", investigationId: "someone-else" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/tools/run_check");
    expect(JSON.parse(String(init.body))).toEqual({ leadId: "l", checkId: "c", investigationId: INV });
  });

  it("with no investigation yet, run_check is refused before any request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(toolsFor(null).run_check!({ leadId: "l", checkId: "c" })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("the web tools exist only when the server has their keys, and carry the investigation id", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(Object.keys(toolsFor(INV))).not.toContain("web_coverage");
    const searchOnly = toolsFor(INV, { search: true, check: false });
    expect(Object.keys(searchOnly)).toContain("web_coverage");
    expect(Object.keys(searchOnly)).not.toContain("check_article");
    await toolsFor(INV, { search: true, check: true }).check_article!({ nodeId: "client:1", resultId: "x.y", investigationId: "someone-else" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/tools/check_article");
    expect(JSON.parse(String(init.body))).toEqual({ nodeId: "client:1", resultId: "x.y", investigationId: INV });
    await expect(toolsFor(null, { search: true, check: true }).web_coverage!({ nodeId: "client:1" })).rejects.toThrow();
    expect(Object.keys(searchOnly)).not.toContain("member_said");
    await toolsFor(INV, { search: true, check: true, said: true }).member_said!({ nodeId: "bill:s1367-119", bioguideId: "C001088" });
    const [saidUrl, saidInit] = fetchMock.mock.calls[1]!;
    expect(saidUrl).toBe("/api/tools/member_said");
    expect(JSON.parse(String(saidInit.body))).toEqual({ nodeId: "bill:s1367-119", bioguideId: "C001088", investigationId: INV });
  });
});
