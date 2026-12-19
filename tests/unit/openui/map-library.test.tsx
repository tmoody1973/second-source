// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Renderer } from "@openuidev/react-lang";
import { createParser } from "@openuidev/react-lang";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { MapProvider } from "@/components/map/map-context";
import { checkStream } from "@/lib/map/check-stream";
import { mergeMap } from "@/lib/map/merge";
import { mapPrompt, mapUiLibrary } from "@/lib/openui/library";
import type { StreamEvent } from "@/lib/stream/events";
import { installReactFlowShims } from "../components/rf-shims";
import { chunked, lookupFromCache, REPORTER, reply } from "../map/helpers";

beforeAll(installReactFlowShims);
afterEach(cleanup);

async function firstAnswer(): Promise<string> {
  const text = reply(REPORTER);
  const events: StreamEvent[] = [];
  const deps = { lookup: lookupFromCache, maxNewNodes: 12, existingNodeIds: new Set<string>() };
  for await (const e of checkStream(chunked(text, 9999), deps)) events.push(e);
  const map = events.flatMap((e) => (e.type === "statements" && e.target === "map" ? [e.text] : []));
  return mergeMap("", map);
}
const definitions = (text: string) => [...text.matchAll(/= MapNode\(/g)].length;

describe("map library", () => {
  it("parses the saved first answer into a MapCanvas with one node per MapNode statement", async () => {
    const program = await firstAnswer();
    const root = createParser(mapUiLibrary.toJSONSchema(), "MapCanvas").parse(program).root as unknown as { typeName: string; props: { nodes: unknown[]; links: unknown[] } };
    expect(root.typeName).toBe("MapCanvas");
    expect(root.props.nodes).toHaveLength(definitions(reply(REPORTER)));
    expect(root.props.links).toHaveLength(8);
  });

  it("names the three components and the node cap in its system prompt", () => {
    const prompt = mapPrompt();
    for (const name of ["MapCanvas", "MapNode", "MapLink"]) expect(prompt).toContain(name);
    expect(prompt).toContain("At most 12 new nodes per reply");
  });

  it("renders the first answer: 12 node buttons (8 until '+ 2 more' shows the last 2 organizations and their firms), 8 solid links, none dashed", async () => {
    const program = await firstAnswer();
    const { container } = render(
      <MapProvider value={{ onSelectNode: () => {} }}>
        <div style={{ width: 1600, height: 900 }}><Renderer response={program} library={mapUiLibrary} /></div>
      </MapProvider>,
    );
    const boxes = () => screen.getAllByRole("button", { name: /^[A-Z]/ }).filter((b) => b.hasAttribute("data-state"));
    expect(boxes()).toHaveLength(8); // two firms hired only by the hidden two are hidden with them
    fireEvent.click(screen.getByRole("button", { name: "+ 2 more organizations" }));
    expect(boxes()).toHaveLength(12);
    expect(container.querySelectorAll('path[data-tier="solid"]')).toHaveLength(8);
    expect(container.querySelectorAll('path[data-tier="dashed"]')).toHaveLength(0);
  });
});
