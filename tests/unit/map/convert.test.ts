import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONVERSIONS, convertAll, convertReply, DROP_REASON, syntheticTap8 } from "@/scripts/fixtures/convert-lib";
import type { LdaFiling } from "@/lib/sources/lda";
import { GEMINI_DEEPER, reply, REPORTER, SYNTHETIC_TAP_8 } from "./helpers";
import { citedUuids, convertPanel } from "@/scripts/fixtures/convert-panel";

const DIR = "tests/fixtures/replies";
const cache = JSON.parse(readFileSync(`${DIR}/record-cache.json`, "utf8")) as LdaFiling[];
const converted = convertAll(cache, (name) => readFileSync(`${DIR}/${name}`, "utf8"));

describe("Phase 0 reply conversion (decision 019)", () => {
  it("the record cache holds the 15 full filings", () => {
    expect(cache).toHaveLength(15);
    expect(cache.every((f) => Array.isArray(f.lobbying_activities) && f.client?.id && f.registrant?.id)).toBe(true);
  });

  it.each(CONVERSIONS.map((c) => c.name))("output for %s equals the committed files byte for byte", (name) => {
    const out = converted.get(name);
    expect(out).toBeDefined();
    expect(out?.text).toBe(readFileSync(`${DIR}/${name.replace(/\.txt$/, ".phase1.txt")}`, "utf8"));
    const sidecar = `${DIR}/${name.replace(/\.txt$/, ".phase1.dropped.json")}`;
    if (out && out.dropped.length > 0) expect(`${JSON.stringify(out.dropped, null, 2)}\n`).toBe(readFileSync(sidecar, "utf8"));
    else expect(existsSync(sidecar)).toBe(false);
  });

  it("the synthetic 8-new-node tap equals its committed file", () => {
    expect(syntheticTap8(converted.get("anthropic_claude-sonnet-5.5_effort-low_tap-nodesOnly_r1.txt")?.text ?? "")).toBe(reply(SYNTHETIC_TAP_8));
  });

  it("types ids from the filings and keeps statement names and order", () => {
    const text = reply(REPORTER);
    expect(text).toContain('n1 = MapNode("registrant:76855", "lobbying_firm", "DLA PIPER LLP (US)", null, "ground_truth")');
    expect(text).toContain('n2 = MapNode("client:70592", "organization", "FANUC AMERICA CORPORATION", null, "ground_truth")');
    expect(text).toContain(
      'l1 = MapLink("registrant:76855", "client:70592", "hired", "lda:0200656a-c22b-464c-a506-6fe1932e4dde", "ground_truth", null, null, "2026-01-15")',
    );
    expect(text.startsWith("root = Stack([map, panel])\nmap = MapCanvas([n1, n2,")).toBe(true);
  });

  it("converts the panel half to the Phase 1 shapes, keeping every recorded string (finding 3, rule 8)", () => {
    const text = reply(REPORTER);
    // The recorded title stays, as the card's first part (M2): Phase 1's FilingCard has no title of its own.
    expect(text).toContain('f1 = FilingCard("lda:0200656a-c22b-464c-a506-6fe1932e4dde", [{label: "Filing", value: "FANUC America via DLA Piper, registration"}, {label: "Posted", value: "2026-01-15"}, {label: "Issues", value: "MAN, TRD"}, {label: "Description", value: "Robotics industry and its intersection with AI"}])');
    expect(text).toContain('c2 = {id: "c2", question: "Did these clients lobby on AI earlier under another registrant, so the registration is not a first start?", state: "needs_you", settledBy: "person"}');
    expect(text).not.toMatch(/FilingPart\(|CheckStep\(/);
    // The card names a lead the hunts raise over the reply's own filings; its steps are the CheckSteps list, in schema order.
    expect(text).toMatch(/^lead = LeadCard\("c44aaae7-576e-5d93-9e86-dbcb6db28fc4", "Four DLA Piper registrations[^"]*", "Repeated lobbyist team across clients", \["lda:0200656a-[^\]]*\], "open", \[c1, c2, c3\]\)$/m);
    expect(text).toContain('checks = CheckSteps("c44aaae7-576e-5d93-9e86-dbcb6db28fc4", [c1, c2, c3])');
    expect(citedUuids(text)).not.toContain("c44aaae7-576e-5d93-9e86-dbcb6db28fc4");
  });

  it("a FilingPart with an explanation keeps it (M1), and nothing in the old shapes is left anywhere", () => {
    const deeper = converted.get("anthropic_claude-sonnet-5.5_effort-low_r1_3-deeper.txt")?.text ?? "";
    expect(deeper).toContain('{label: "Lobbyists listed", value: "5, with covered positions", explain: "Covered positions are past government jobs the filer must disclose."}');
    for (const [, out] of converted) expect(out.text).not.toMatch(/FilingPart\(|CheckStep\(/);
  });

  it("refuses a FilingPart or CheckStep it cannot convert, rather than pass it on", () => {
    expect(() => convertPanel('p = FilingCard("0200656a-c22b-464c-a506-6fe1932e4dde", "T", [FilingPart("a")])', cache)).toThrow(/FilingPart/);
    expect(() => convertPanel('s = CheckStep("c1", "Q?")', cache)).toThrow(/CheckStep/);
  });

  it("every FilingCard and record ref in the committed replies and streams is typed lda: (M3)", () => {
    const files = [
      ...readdirSync(DIR).filter((f) => f.endsWith(".phase1.txt")).map((f) => readFileSync(`${DIR}/${f}`, "utf8")),
      ...readdirSync("tests/fixtures/streams").filter((f) => f.endsWith(".ndjson")).map((f) => readFileSync(`tests/fixtures/streams/${f}`, "utf8").replaceAll('\\"', '"')),
    ];
    for (const text of files) {
      for (const m of text.matchAll(/FilingCard\("([^"]*)"/g)) expect(m[1]).toMatch(/^lda:/);
      const leadIds = new Set([...text.matchAll(/(?:LeadCard|CheckSteps)\("([^"]+)"/g)].map((m) => m[1]));
      // A bare uuid in quotes is only ever a lead's own id; every filing is named by its typed ref.
      for (const m of text.matchAll(/"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"/g)) expect(leadIds.has(m[1])).toBe(true);
    }
  });

  it("leaves a lead id as recorded when the hunts raise no lead on its filings (the pipeline then drops it, rule 6)", () => {
    const text = reply(GEMINI_DEEPER);
    expect(text).toContain('lead_inv = LeadCard("lead_inv_ai", ');
    expect(text).toContain('inv_refs = ["lda:2280fc65-a4cc-4736-9acb-dc61c127742a", ');
  });

  it("drops model-drawn leads and their links, lists them, and rebuilds the canvas without them (rule 6)", () => {
    const out = converted.get("anthropic_claude-sonnet-5.5_effort-low_r1_1-reporter.txt");
    expect(out?.text).not.toMatch(/"lead"|MapNode\("x"/);
    expect(out?.text).toContain("map = MapCanvas([n1, n2, n3, n4, n5, n6, n7, n8, n9, n10, n11, n12], [l1, l2, l3, l4, l5, l6, l7, l8])");
    expect(out?.dropped.map((d) => d.statement)).toEqual(["n13", "l9", "l10", "l11", "l12"]);
    expect(out?.dropped.every((d) => d.reason === DROP_REASON && d.line.includes("Map"))).toBe(true);
  });

  it("types lobbyists by exact name on the cited filings, and an undefined tap node from its context", () => {
    const sonnet = converted.get("anthropic_claude-sonnet-5.5_effort-low_tap-nodesOnly_r1.txt")?.text ?? "";
    expect(sonnet).toContain('MapNode("lobbyist:143330", "lobbyist", "PAUL NEMETZ"');
    expect(sonnet).toContain('MapLink("lobbyist:143330", "client:71744", "lists_lobbyist", "lda:2280fc65-a4cc-4736-9acb-dc61c127742a"');
    const gemini = converted.get("google_gemini-3.8-flash_effort-low_tap-nodesOnly_r1.txt")?.text ?? "";
    expect(gemini).toContain('MapLink("registrant:314237", "lobbyist:139073", "lists_lobbyist"');
  });

  it("fails loudly and lists every node it cannot trace to a filed id", () => {
    const text = [
      'n1 = MapNode("firm", "lobbying_firm", "X LLP")',
      'n2 = MapNode("nobody", "lobbyist", "NOBODY AT ALL", "2280fc65-a4cc-4736-9acb-dc61c127742a")',
      'n3 = MapNode("house", "committee", "HOUSE OF REPRESENTATIVES", "5e482f9b-018d-4823-a4c8-9ca11c77bf4e")',
      'l1 = MapLink("firm", "nobody", "2280fc65-a4cc-4736-9acb-dc61c127742a", true, "listed lobbyist")',
      "",
    ].join("\n");
    expect(() => convertReply(text, cache)).toThrow(/nobody[\s\S]*house/);
  });

  it("refuses the OpenAI tap reply (committees have no filed id), rather than guess", () => {
    expect(() => convertReply(readFileSync(`${DIR}/openai_gpt-6-luna-fast_effort-low_tap-nodesOnly_r1.txt`, "utf8"), cache)).toThrow(/house/);
  });
});
