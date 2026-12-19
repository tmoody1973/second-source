import { describe, expect, it } from "vitest";
import { checkStream } from "@/lib/map/check-stream";
import type { StreamEvent } from "@/lib/stream/events";
import { chunked, lookupFromCache, REPORTER, reply } from "./helpers";

const run = async (text: string, size: number): Promise<string[]> => {
  const out: StreamEvent[] = [];
  const deps = { lookup: lookupFromCache, maxNewNodes: 12, existingNodeIds: new Set<string>() };
  for await (const e of checkStream(chunked(text, size), deps)) out.push(e);
  return out.map((e) => JSON.stringify(e)).sort();
};

const NODE = 'a = MapNode("client:1", "organization", "X", null, "tentative")';

describe("checkStream: chunking never changes what is accepted (ruling 1)", () => {
  it("the first-answer fixture gives the same events at every chunk size 1..64", async () => {
    const text = reply(REPORTER);
    const whole = await run(text, 100_000);
    for (let size = 1; size <= 64; size++) expect(await run(text, size), `chunk ${size}`).toEqual(whole);
  }, 30_000); // 65 full runs of the first answer through checkStream; under a second alone, more on a loaded machine

  it("a comment between a statement and a `?` continuation gives the same events at every chunk size", async () => {
    // lang-core continues the node line with the `?` line even across a comment; held back, the statement is judged once.
    const text = `${NODE}\n// a note between\n? 1 : 2\nb = MapNode("client:2", "organization", "Y", null, "tentative")\n`;
    const whole = await run(text, 100_000);
    for (let size = 1; size <= 64; size++) expect(await run(text, size), `chunk ${size}`).toEqual(whole);
  });

  it("two comment lines before the continuation behave the same", async () => {
    const text = `${NODE}\n// one\n// two\n? 1 : 2\n`;
    const whole = await run(text, 100_000);
    for (let size = 1; size <= 64; size++) expect(await run(text, size), `chunk ${size}`).toEqual(whole);
  });
});
