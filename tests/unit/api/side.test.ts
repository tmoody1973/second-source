// Task 29: activity is pushed from a callback while the reply's statements come from an async stream; the route sends both, in
// the order they happened, and an activity is not held back until the next statement arrives.
import { describe, expect, it } from "vitest";
import { sideChannel, withSide } from "@/lib/stream/side";

describe("withSide", () => {
  it("sends what was pushed while the main stream waits, before the main stream's next value", async () => {
    const side = sideChannel<string>();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    async function* main() {
      yield "m1";
      await gate;
      yield "m2";
    }
    const out: string[] = [];
    const it = withSide(main(), side);
    out.push(JSON.stringify((await it.next()).value));
    const next = it.next(); // main is waiting at the gate
    side.push("s1");
    out.push(JSON.stringify((await next).value)); // s1 comes out without waiting for m2
    release();
    for await (const x of it) out.push(JSON.stringify(x));
    expect(out).toEqual(['{"main":"m1"}', '{"side":"s1"}', '{"main":"m2"}']);
  });

  it("sends anything pushed during the last main value before it ends", async () => {
    const side = sideChannel<string>();
    async function* main() {
      side.push("s1");
      yield "m1";
      side.push("s2");
    }
    const out: unknown[] = [];
    for await (const x of withSide(main(), side)) out.push(x);
    expect(out).toEqual([{ side: "s1" }, { main: "m1" }, { side: "s2" }]);
  });

  it("a main stream that throws still throws", async () => {
    const side = sideChannel<string>();
    async function* main(): AsyncGenerator<string> {
      throw new Error("boom");
    }
    await expect((async () => {
      for await (const _ of withSide(main(), side)) void _;
    })()).rejects.toThrow("boom");
  });
});
