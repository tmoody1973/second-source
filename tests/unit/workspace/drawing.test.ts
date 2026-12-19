// A click on a box that an unfinished stream drew waits for that stream's done: the server saves a stream's boxes only as it
// ends, and both /api/tap and /api/ask (panel) refuse a box not yet saved on the map (Task 20b fix round 1).
import { describe, expect, it } from "vitest";
import { clickBox, drawingEnded, drawingEvent, drawingStarted, noDrawing } from "@/lib/workspace/investigation";
import type { StreamEvent } from "@/lib/stream/events";

const node = (id: string): StreamEvent => ({ type: "statements", target: "map", text: `n_${id.replace(/\W/g, "_")} = MapNode("${id}", "organization", "X", null, "tentative")` });
const BOX = "registrant:401108852";

describe("held clicks", () => {
  it("a click on a box an unfinished stream drew is held, and sent once that stream ends with done", () => {
    let d = drawingStarted(noDrawing, "first");
    d = drawingEvent(d, "first", node(BOX));
    const c = clickBox(d, BOX);
    expect(c.send).toBe(false);
    const end = drawingEnded(c.drawing, "first");
    expect(end.send).toBe(BOX);
    expect(end.drawing).toEqual(noDrawing);
  });

  it("a click on a box whose stream is done, or that no running stream drew, is sent at once", () => {
    let d = drawingStarted(noDrawing, "first");
    d = drawingEvent(d, "first", node(BOX));
    d = drawingEnded(d, "first").drawing;
    expect(clickBox(d, BOX).send).toBe(true);
    const other = drawingEvent(drawingStarted(d, "tap-2"), "tap-2", node("client:70592"));
    const c = clickBox(other, BOX);
    expect(c.send).toBe(true);
    expect(drawingEnded(c.drawing, "tap-2").send).toBeNull(); // nothing was held on the tap
  });

  it.each([
    ["error", { type: "error", message: "The answer could not be completed. Try again." }],
    ["a cut-off reply", { type: "reply_cut_off", reason: "no_done" }],
  ] as [string, StreamEvent][])("a held click is dropped when its stream ends in %s", (_n, bad) => {
    let d = drawingEvent(drawingStarted(noDrawing, "first"), "first", node(BOX));
    d = clickBox(d, BOX).drawing;
    d = drawingEvent(d, "first", bad);
    const end = drawingEnded(d, "first");
    expect(end.send).toBeNull();
    expect(end.drawing).toEqual(noDrawing);
  });

  it("a newer click replaces a held one", () => {
    let d = drawingEvent(drawingStarted(noDrawing, "first"), "first", node(BOX));
    d = drawingEvent(d, "first", node("client:70592"));
    d = clickBox(d, BOX).drawing;
    d = clickBox(d, "client:70592").drawing;
    expect(drawingEnded(d, "first").send).toBe("client:70592");
    const saved = clickBox(clickBox(d, BOX).drawing, "client:1"); // a click on a saved box sends now and drops the held one
    expect(saved.send).toBe(true);
    expect(drawingEnded(saved.drawing, "first").send).toBeNull();
  });
});
