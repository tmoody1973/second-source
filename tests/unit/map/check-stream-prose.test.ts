import { describe, expect, it } from "vitest";
import { checkStream } from "@/lib/map/check-stream";
import type { StreamEvent } from "@/lib/stream/events";
import { chunked, lookupFromCache, NO_RECORDS, reply } from "./helpers";

const run = async (text: string, size = 7): Promise<StreamEvent[]> => {
  const out: StreamEvent[] = [];
  for await (const e of checkStream(chunked(text, size), { lookup: lookupFromCache, maxNewNodes: 12, existingNodeIds: new Set() })) out.push(e);
  return out;
};
const panelTexts = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" && e.target === "panel" ? [e.text] : []));
const baseline = async () => panelTexts(await run(reply(NO_RECORDS)));

describe("checkStream: prose is never a statement", () => {
  const prose = "Let me check the records.";
  it.each([
    ["narration before, with a blank line", `${prose}\n\n`],
    ["narration before, one newline", `${prose}\n`],
    ["two lines of narration", `${prose}\nI will look at the filings next.\n`],
  ])("%s: the statements still arrive and the prose never does", async (_n, lead) => {
    const es = await run(lead + reply(NO_RECORDS));
    expect(panelTexts(es)).toEqual(await baseline());
    expect(JSON.stringify(es)).not.toContain("check the records");
    expect(es.some((e) => e.type === "statement_dropped" && e.reason === "prose")).toBe(true);
  });

  it("narration between statements is dropped too", async () => {
    const lines = reply(NO_RECORDS).split("\n");
    const text = [lines[0], "Now the panel.", ...lines.slice(1)].join("\n");
    const es = await run(text);
    expect(panelTexts(es)).toEqual(await baseline());
    expect(es.filter((e) => e.type === "statement_dropped" && e.reason === "prose")).toHaveLength(1);
  });

  it("a comment is still not prose", async () => {
    const es = await run(`// a note\n${reply(NO_RECORDS)}`);
    expect(es.some((e) => e.type === "statement_dropped")).toBe(false);
  });
});
