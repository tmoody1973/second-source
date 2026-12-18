// Rules review I8 (rule 8): a box needs a record behind its id, and its name is the one that record files. A box with none is
// dropped with its lines, so a name the model made up is never drawn or saved app-wide. The model cannot set a box's state
// (rules minor 1): "dropped" and "selected" are the app's.
import { describe, expect, it } from "vitest";
import { checkStream } from "@/lib/map/check-stream";
import type { StreamEvent } from "@/lib/stream/events";
import { chunked, lookupFromCache } from "./helpers";

const FILED: Record<string, string> = { "client:1": "ACME CORPORATION", "registrant:2": "FIRM TWO LLC", "committee:SSBK": "Senate Committee on Banking, Housing, and Urban Affairs" };
const backing = async (id: string) => FILED[id] ?? null;
const run = async (text: string): Promise<StreamEvent[]> => {
  const out: StreamEvent[] = [];
  for await (const e of checkStream(chunked(text, 9999), { lookup: lookupFromCache, maxNewNodes: 12, existingNodeIds: new Set(), backing })) out.push(e);
  return out;
};
const mapText = (es: StreamEvent[]) => es.flatMap((e) => (e.type === "statements" && e.target === "map" ? [e.text] : [])).join("");

describe("a box needs a backing record (rules I8)", () => {
  it("a box with a record is drawn under the record's name, whatever the model wrote", async () => {
    const es = await run('a = MapNode("client:1", "organization", "Acme, the big one", null, "ground_truth")\n');
    expect(mapText(es)).toBe('a = MapNode("client:1", "organization", "ACME CORPORATION", null, "tentative")\n');
  });

  it("a box no record backs is dropped, with any line to it; nothing under its name is drawn", async () => {
    const es = await run([
      'x = MapNode("client:999999", "organization", "Sen. Example Leadership PAC", null, "ground_truth")',
      'f = MapNode("registrant:2", "lobbying_firm", "Firm", null, "tentative")',
      'l = MapLink("registrant:2", "client:999999", "hired", "lda:00000000-0000-4000-8000-000000000000", "ground_truth")',
    ].join("\n") + "\n");
    expect(es).toContainEqual({ type: "statement_dropped", name: "x", reason: "record_not_on_file" });
    expect(es).toContainEqual(expect.objectContaining({ type: "link_dropped", from: "registrant:2", to: "client:999999", reason: "record_not_on_file" }));
    expect(mapText(es)).not.toContain("Sen. Example");
    expect(mapText(es)).toContain('"FIRM TWO LLC"');
  });

  it("the model's state is never kept: a box it marks dropped or selected is drawn as normal", async () => {
    const es = await run('a = MapNode("client:1", "organization", "Acme", null, "tentative", "dropped")\n');
    expect(mapText(es)).toBe('a = MapNode("client:1", "organization", "ACME CORPORATION", null, "tentative", null)\n');
  });

  it("a sublabel's count is taken out (rules I5)", async () => {
    const es = await run('a = MapNode("client:1", "organization", "Acme", "12 filings since 2025", "tentative")\n');
    expect(mapText(es)).toBe('a = MapNode("client:1", "organization", "ACME CORPORATION", "filings since 2025", "tentative")\n');
  });

  it("a committee box takes the roster's name, never the model's", async () => {
    const es = await run('a = MapNode("committee:SSBK", "committee", "The Banking Gang", null, "tentative")\n');
    expect(mapText(es)).toContain("Senate Committee on Banking, Housing, and Urban Affairs");
    expect(mapText(es)).not.toContain("Banking Gang");
  });
});
