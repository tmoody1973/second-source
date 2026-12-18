// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useInvestigation } from "@/lib/workspace/use-investigation";
import { decodeEvents, encodeEvent, type StreamEvent } from "@/lib/stream/events";

const INV = "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11";
const stream = (name: string): StreamEvent[] => decodeEvents(readFileSync(`tests/fixtures/streams/${name}.ndjson`, "utf8"), "").events;
const FIRST = stream("first-answer");
const TAP = stream("tap-invariant");
const PANEL = stream("panel-invariant");
const nodeIds = (map: string) => [...map.matchAll(/= MapNode\("([^"]+)"/g)].map((m) => m[1] as string);
const panel = (text: string): StreamEvent => ({ type: "statements", target: "panel", text });
const node = (name: string, id: string): StreamEvent => ({ type: "statements", target: "map", text: `${name} = MapNode("${id}", "lobbyist", "${id}", null, "tentative")\n` });
const DONE: StreamEvent = { type: "done" };

type Call = { url: string; body: Record<string, unknown>; signal: AbortSignal; send: (...es: StreamEvent[]) => void; end: () => void };
let calls: Call[];
let status: number;

beforeEach(() => {
  calls = [];
  status = 200;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    let ctrl!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctrl = c) });
    const enc = new TextEncoder();
    const signal = init.signal as AbortSignal;
    let dead = false; // an aborted stream has errored: later sends and ends do nothing, as on a real connection
    signal.addEventListener("abort", () => {
      dead = true;
      ctrl.error(new DOMException("aborted", "AbortError"));
    });
    calls.push({
      url, body: JSON.parse(String(init.body)), signal,
      send: (...es) => void (dead || ctrl.enqueue(enc.encode(es.map(encodeEvent).join("")))),
      end: () => void (dead || ((dead = true), ctrl.close())),
    });
    if (status !== 200) return new Response(JSON.stringify({ error: "No such investigation." }), { status });
    return new Response(body, { status: 200, headers: { "x-investigation-id": INV } });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The retry key on the error notice with these words. */
const retryOf = (hook: { result: { current: ReturnType<typeof useInvestigation> } }, message: string): string =>
  hook.result.current.notices.find((n) => n.event.type === "error" && n.event.message === message)?.retry ?? "none";
const last = (url: string) => calls.filter((c) => c.url === url).at(-1) as Call;

async function answered() {
  const hook = renderHook(() => useInvestigation());
  act(() => void hook.result.current.ask("Who started lobbying on AI bills this year?"));
  await waitFor(() => expect(calls).toHaveLength(1));
  act(() => {
    calls[0]!.send(...FIRST);
    calls[0]!.end();
  });
  await waitFor(() => expect(hook.result.current.pending).toEqual({ tap: 0, panel: 0 }));
  return hook;
}

async function tapped(hook: Awaited<ReturnType<typeof answered>>, nodeId: string) {
  const before = calls.length;
  act(() => void hook.result.current.tap(nodeId));
  await waitFor(() => expect(calls.length).toBe(before + 2));
  return { map: calls.slice(before).find((c) => c.url === "/api/tap") as Call, panel: calls.slice(before).find((c) => c.url === "/api/ask") as Call };
}

describe("useInvestigation: the first answer", () => {
  it("asks once for a first answer, then holds the map, the panel and the investigation id", async () => {
    const { result } = await answered();
    expect(calls[0]!.url).toBe("/api/ask");
    expect(calls[0]!.body).toEqual({ kind: "first_answer", person: "everyone", question: "Who started lobbying on AI bills this year?" });
    expect(result.current.investigationId).toBe(INV);
    expect(nodeIds(result.current.map)).toHaveLength(12);
    expect(result.current.panel).toMatch(/^root = Panel\("New AI-related registrations, 2026"/);
    expect(result.current.notices.filter((n) => n.event.type === "statement_dropped")).toEqual([]); // the converted fixture shows every part (finding 3)
    expect(result.current.panel).toMatch(/\nlead = LeadCard\("c44aaae7-576e-5d93-9e86-dbcb6db28fc4"/);
  });
});

describe("useInvestigation: taps (Review Focus 4)", () => {
  it("two taps in a row: every node once, both branches kept, selection and panel on the second, the first panel aborted", async () => {
    const hook = await answered();
    const one = await tapped(hook, "registrant:314237");
    act(() => one.map.send(...TAP.slice(0, 3))); // the first branch is half done
    const two = await tapped(hook, "registrant:76855");
    expect(one.panel.signal.aborted).toBe(true);
    expect(two.panel.signal.aborted).toBe(false);
    act(() => {
      one.map.send(...TAP.slice(3));
      one.map.end();
      one.panel.end();
      two.map.send(node("tn_client_70592", "client:70592"), node("tn_lobbyist_1", "lobbyist:1"), DONE); // one already on the map
      two.map.end();
      two.panel.send(panel('panel = Panel("DLA PIPER LLP (US)", [t])\n'), panel('t = TextBlock("A registration posted 2026-01-15.")\n'), DONE);
      two.panel.end();
    });
    await waitFor(() => expect(hook.result.current.pending).toEqual({ tap: 0, panel: 0 }));
    const ids = nodeIds(hook.result.current.map);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ["lobbyist:139073", "lobbyist:141267", "lobbyist:1", "client:70592"]) expect(ids).toContain(id);
    expect(hook.result.current.selectedNodeId).toBe("registrant:76855");
    expect(hook.result.current.panel).toContain("DLA PIPER LLP (US)");
  });

  it("the tap body carries person, investigation and node only (the server rebuilds the map)", async () => {
    const hook = await answered();
    const { map, panel: p } = await tapped(hook, "registrant:314237");
    expect(map.body).toEqual({ person: "everyone", investigationId: INV, nodeId: "registrant:314237" });
    expect(p.body).toEqual({ kind: "panel", person: "everyone", investigationId: INV, nodeId: "registrant:314237" });
  });

  it("merge keys on node id and on (from, to, record), never on the statement name (ruling 1)", async () => {
    const hook = await answered();
    const { map } = await tapped(hook, "registrant:76855");
    const l1 = 'l1 = MapLink("registrant:76855", "lobbyist:1", "lists_lobbyist", "lda:0200656a-c22b-464c-a506-6fe1932e4dde", "ground_truth")\n';
    act(() => {
      map.send(node("n1", "lobbyist:1"), { type: "statements", target: "map", text: l1 }, node("n2", "client:70592"), DONE);
      map.end();
    });
    await waitFor(() => expect(hook.result.current.pending.tap).toBe(0));
    const m = hook.result.current.map;
    expect(m).toContain('MapLink("registrant:76855", "client:70592", "hired"'); // the first answer's l1 is still there
    expect(m).toContain('MapLink("registrant:76855", "lobbyist:1", "lists_lobbyist"');
    expect(m).toContain('MapNode("registrant:76855", "lobbying_firm", "DLA PIPER LLP (US)"'); // n1 was not replaced
    expect(nodeIds(m).filter((id) => id === "client:70592")).toHaveLength(1);
  });

  it("a limit event mid-tap keeps every node already merged and adds none after it", async () => {
    const hook = await answered();
    const { map, panel: p } = await tapped(hook, "registrant:314237");
    act(() => {
      map.send(node("tn_a", "lobbyist:10"), { type: "limit", reason: "person_cap", message: "You've used today's free answers. They reset at midnight Eastern." }, node("tn_b", "lobbyist:11"), DONE);
      map.end();
      p.end();
    });
    await waitFor(() => expect(hook.result.current.pending).toEqual({ tap: 0, panel: 0 }));
    const ids = nodeIds(hook.result.current.map);
    expect(ids).toContain("lobbyist:10");
    expect(ids).not.toContain("lobbyist:11");
    expect(ids).toHaveLength(13);
    expect(hook.result.current.notices.some((n) => n.event.type === "limit")).toBe(true);
  });

  it("no_records draws nothing on the map and is kept as a panel notice (rule 5)", async () => {
    const hook = await answered();
    const before = hook.result.current.map;
    const { map, panel: p } = await tapped(hook, "registrant:314237");
    act(() => {
      map.send({ type: "no_records", source: "lda" }, DONE);
      map.end();
      p.end();
    });
    await waitFor(() => expect(hook.result.current.pending.tap).toBe(0));
    expect(hook.result.current.map).toBe(before);
    expect(hook.result.current.notices).toContainEqual({ channel: "panel", event: { type: "no_records", source: "lda" } });
  });

  it("repaired: the panel statements sent before it are replaced by the repaired ones", async () => {
    const hook = await answered();
    const { map, panel: p } = await tapped(hook, "registrant:314237");
    act(() => {
      p.send(panel('panel = Panel("Broken", [x])\n'), { type: "repaired" }, panel('panel = Panel("INVARIANT LLC", [t])\n'), panel('t = TextBlock("Four registrations.")\n'), DONE);
      p.end();
      map.end();
    });
    await waitFor(() => expect(hook.result.current.pending.panel).toBe(0));
    expect(hook.result.current.panel).not.toContain("Broken");
    expect(hook.result.current.panel).toContain("INVARIANT LLC");
  });

  it("a refused request becomes an error notice with the server's words", async () => {
    const hook = await answered();
    status = 404;
    act(() => void hook.result.current.tap("registrant:314237"));
    await waitFor(() => expect(hook.result.current.pending).toEqual({ tap: 0, panel: 0 }));
    expect(hook.result.current.notices.some((n) => n.event.type === "error" && n.event.message === "No such investigation.")).toBe(true);
  });
});

describe("useInvestigation: a click on a box still being drawn (Task 20b fix round 1)", () => {
  const BOX = "registrant:314237"; // drawn by the first answer
  async function drawing() {
    const hook = renderHook(() => useInvestigation());
    act(() => void hook.result.current.ask("Who started lobbying on AI bills this year?"));
    await waitFor(() => expect(calls).toHaveLength(1));
    act(() => calls[0]!.send(...FIRST.filter((e) => e.type !== "done")));
    await waitFor(() => expect(nodeIds(hook.result.current.map)).toContain(BOX));
    act(() => void hook.result.current.tap(BOX));
    return hook;
  }

  it("is held while the first answer streams, then its panel and tap go out after done", async () => {
    const hook = await drawing();
    expect(calls).toHaveLength(1);
    expect(hook.result.current.selectedNodeId).toBeNull();
    act(() => {
      calls[0]!.send(DONE);
      calls[0]!.end();
    });
    await waitFor(() => expect(calls).toHaveLength(3));
    expect(calls.slice(1).map((c) => [c.url, c.body.nodeId])).toEqual(expect.arrayContaining([["/api/tap", BOX], ["/api/ask", BOX]]));
    expect(hook.result.current.selectedNodeId).toBe(BOX);
  });

  it("is dropped when that stream ends in an error: no request, nothing new for the box", async () => {
    const hook = await drawing();
    act(() => {
      calls[0]!.send({ type: "error", message: "The answer could not be completed. Try again." }, DONE);
      calls[0]!.end();
    });
    await waitFor(() => expect(hook.result.current.pending).toEqual({ tap: 0, panel: 0 }));
    expect(calls).toHaveLength(1);
    expect(hook.result.current.selectedNodeId).toBeNull();
  });
});

describe("useInvestigation: person and retry", () => {
  it("setPerson re-requests only the panel for the selected node", async () => {
    const hook = await answered();
    const t = await tapped(hook, "registrant:314237");
    act(() => {
      t.map.end();
      t.panel.send(...PANEL);
      t.panel.end();
    });
    await waitFor(() => expect(hook.result.current.panel).toMatch(/^root = Panel\("Invariant LLC Filings"/));
    const before = calls.length;
    act(() => void hook.result.current.setPerson("broadcast"));
    await waitFor(() => expect(calls.length).toBe(before + 1));
    expect(last("/api/ask").body).toEqual({ kind: "panel", person: "broadcast", investigationId: INV, nodeId: "registrant:314237" });
    expect(calls.slice(before).some((c) => c.url === "/api/tap")).toBe(false);
    expect(hook.result.current.person).toBe("broadcast");
  });

  it("the panel keeps the person it was asked for; a new box picked after the switch is asked as the new person (finding 4)", async () => {
    const hook = await answered();
    expect(hook.result.current.panelPerson).toBe("everyone"); // Everyone is the default (Task 31)
    act(() => void hook.result.current.setPerson("broadcast"));
    expect(hook.result.current.person).toBe("broadcast");
    expect(hook.result.current.panelPerson).toBe("everyone"); // the first answer's panel is not asked again
    await tapped(hook, "registrant:314237");
    expect(last("/api/ask").body).toMatchObject({ kind: "panel", person: "broadcast" });
    expect(hook.result.current.panelPerson).toBe("broadcast");
  });

  it("Try again resends the request of the newest error, and clears only that error's notice (fix round 1)", async () => {
    const hook = await answered();
    const { map, panel: p } = await tapped(hook, "registrant:314237");
    act(() => {
      p.send({ type: "error", message: "The panel could not be completed. Try again." }, DONE);
      p.end();
    });
    await waitFor(() => expect(hook.result.current.pending.panel).toBe(0));
    act(() => {
      map.send({ type: "error", message: "The tap could not be completed. Try again." }, DONE);
      map.end();
    });
    await waitFor(() => expect(hook.result.current.pending.tap).toBe(0));
    const before = calls.length;
    act(() => void hook.result.current.retry(retryOf(hook, "The tap could not be completed. Try again.")));
    await waitFor(() => expect(calls.length).toBe(before + 1));
    expect(calls.at(-1)!.url).toBe("/api/tap");
    expect(calls.at(-1)!.body).toEqual(map.body);
    const errors = hook.result.current.notices.flatMap((n) => (n.event.type === "error" ? [n.event.message] : []));
    expect(errors).toEqual(["The panel could not be completed. Try again."]);
  });

  // T30a, the Try-again bug parked from Task 29: after the newer error's retry, the older error's button sent nothing.
  it("after one error's Try again, the other error's Try again still resends its own request", async () => {
    const hook = await answered();
    const { map, panel: p } = await tapped(hook, "registrant:314237");
    act(() => {
      p.send({ type: "error", message: "The panel could not be completed. Try again." }, DONE);
      p.end();
      map.send({ type: "error", message: "The tap could not be completed. Try again." }, DONE);
      map.end();
    });
    await waitFor(() => expect(hook.result.current.pending).toEqual({ tap: 0, panel: 0 }));
    act(() => void hook.result.current.retry(retryOf(hook, "The tap could not be completed. Try again.")));
    await waitFor(() => expect(last("/api/tap")).not.toBe(map));
    act(() => {
      last("/api/tap").send(DONE);
      last("/api/tap").end();
    });
    const before = calls.length;
    act(() => void hook.result.current.retry(retryOf(hook, "The panel could not be completed. Try again.")));
    await waitFor(() => expect(calls.length).toBe(before + 1));
    expect(calls.at(-1)!.url).toBe("/api/ask");
    expect(calls.at(-1)!.body).toEqual(p.body);
  });

  it("each error notice carries its own request's retry key", async () => {
    const hook = await answered();
    const { map, panel: p } = await tapped(hook, "registrant:314237");
    act(() => {
      p.send({ type: "error", message: "Same words." }, DONE);
      p.end();
      map.send({ type: "error", message: "Same words." }, DONE);
      map.end();
    });
    await waitFor(() => expect(hook.result.current.pending).toEqual({ tap: 0, panel: 0 }));
    const keys = hook.result.current.notices.flatMap((n) => (n.event.type === "error" ? [n.retry] : []));
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
    expect(keys.every((k) => typeof k === "string" && k.startsWith("error:"))).toBe(true);
  });

  it("retry(source) runs again the request whose stream said that source could not be checked", async () => {
    const hook = await answered();
    const { map, panel: p } = await tapped(hook, "registrant:314237");
    act(() => {
      map.send({ type: "could_not_check", source: "lda", retryAfterSec: 30 }, DONE);
      map.end();
      p.end();
    });
    await waitFor(() => expect(hook.result.current.pending.tap).toBe(0));
    const before = calls.length;
    act(() => void hook.result.current.retry("lda"));
    await waitFor(() => expect(calls.length).toBe(before + 1));
    expect(calls.at(-1)!.url).toBe("/api/tap");
    expect(calls.at(-1)!.body).toEqual(map.body);
  });
});

describe("useInvestigation: a panel's lda.gov wait", () => {
  const WAIT: StreamEvent = { type: "source_wait", source: "lda", asked: true, waitSec: 38 };

  it("another stream's done does not clear it; the panel's own first statement and end do", async () => {
    const hook = await answered();
    const { map, panel: p } = await tapped(hook, "registrant:314237");
    act(() => p.send(WAIT));
    await waitFor(() => expect(hook.result.current.panelWait).toEqual({ asked: true, waitSec: 38 }));
    act(() => map.send(DONE)); // the tap's branch finishes first
    await waitFor(() => expect(hook.result.current.pending.tap).toBe(1)); // let the done be applied
    act(() => map.end());
    await waitFor(() => expect(hook.result.current.pending.tap).toBe(0));
    expect(hook.result.current.panelWait).toEqual({ asked: true, waitSec: 38 });
    act(() => p.send(panel('panel = Panel("A", [t])\n')));
    await waitFor(() => expect(hook.result.current.panelWait).toBeNull());
  });

  it("the panel's own done clears it when no statement came", async () => {
    const hook = await answered();
    const { panel: p } = await tapped(hook, "registrant:314237");
    act(() => p.send(WAIT));
    await waitFor(() => expect(hook.result.current.panelWait).not.toBeNull());
    act(() => {
      p.send(DONE);
      p.end();
    });
    await waitFor(() => expect(hook.result.current.panelWait).toBeNull());
  });

  it("a wait from the box tapped before is dropped, never shown under the next box", async () => {
    const hook = await answered();
    const one = await tapped(hook, "registrant:314237");
    const two = await tapped(hook, "registrant:76855");
    act(() => one.panel.send(WAIT)); // the first panel's stream was aborted: its events no longer count
    await new Promise((r) => setTimeout(r, 30));
    expect(hook.result.current.panelWait).toBeNull();
    act(() => two.panel.send({ type: "source_wait", source: "lda", asked: false }));
    await waitFor(() => expect(hook.result.current.panelWait).toEqual({ asked: false }));
  });
});
