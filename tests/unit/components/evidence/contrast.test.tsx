// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { cleanup } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Bars } from "@/components/evidence/Bars";
import { CareerLine } from "@/components/evidence/CareerLine";
import { CouldNotCheck } from "@/components/evidence/CouldNotCheck";
import { FilingCard } from "@/components/evidence/FilingCard";
import { Ledger } from "@/components/evidence/Ledger";
import { MemberCard } from "@/components/evidence/MemberCard";
import { NoRecords } from "@/components/evidence/NoRecords";
import { PeerComparison } from "@/components/evidence/PeerComparison";
import { SourceChip } from "@/components/evidence/SourceChip";
import { StatTile } from "@/components/evidence/StatTile";
import { Timeline } from "@/components/evidence/Timeline";
import { CONGRESS_REF, FEC_REF, LDA_REF, renderWith, row } from "./helpers";

afterEach(cleanup);

// The token source of truth is app/globals.css (Task 1), read here, not retyped.
const css = readFileSync("app/globals.css", "utf8");
const token = (name: string): string => {
  const m = new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`).exec(css);
  if (!m?.[1]) throw new Error(`token --${name} not found in app/globals.css`);
  return m[1];
};
const lum = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
};
export const contrast = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
};

const SIZE_OR_ALIGN = /^text-(xs|sm|base|lg|xl|[2-9]xl|left|right|center|\[\d+px\])$/;
const TEXT_COLOURS = ["bone", "mute", "coral"]; // the only colour tokens the evidence components may use for text on panel
// Text on a bone ground (an active control inverted to bone, DESIGN.md): on-light, and only next to bg-bone.
const ON_BONE = "on-light";

const samples: ReactElement[] = [
  <SourceChip key="1" sourceRef={LDA_REF} label="LDA filing" date="2025-03-04" tier="tentative" />,
  <StatTile key="2" value="120,000" unit="USD" label="Lobbying income" sourceRef={LDA_REF} />,
  <Ledger key="3" total groupBy="to" rows={[row(), row({ onBehalfOf: true }), row({ filedBy: "committee", sourceRef: FEC_REF })]} />,
  <Timeline key="4" events={[{ date: "2025-04-09", label: "Introduced", kind: "vote", sourceRef: CONGRESS_REF }]} highlightRange={{ from: "2025-01-01", to: "2025-12-31" }} />,
  <FilingCard key="5" filingRef={LDA_REF} parts={[{ label: "Income", value: "$1", explain: "why" }]} />,
  <CareerLine key="6" posts={[{ title: "t", employer: "e", from: "2015", sourceRef: LDA_REF }]} />,
  <PeerComparison key="7" subject={{ label: "a", value: 2, sourceRef: LDA_REF }} peers={[{ label: "b", value: 1, sourceRef: LDA_REF }]} measure="m" unit="USD" />,
  <MemberCard key="8" member={{ name: "n", party: "D", state: "DE", chamber: "Senate", since: "2010" }} committees={["c"]} bills={[]} received={[]} moneyStatus="appointed_no_campaign_records" />,
  <NoRecords key="9" subject="s" source="lda.gov" />,
  <CouldNotCheck key="10" source="lda.gov" retryAfterSec={5} />,
  <StatTile key="11" value={2220000} unit="USD" label="Reported income" sourceRefs={[LDA_REF, CONGRESS_REF]} sub="56 reports" />,
  <Bars key="12" measure="m" unit="USD" bars={[{ label: "a", value: 2, sourceRefs: [LDA_REF], note: "1 filing" }, { label: "b", value: 1, sourceRefs: [LDA_REF, FEC_REF] }]} />,
  <Ledger key="13" rows={[row({ badges: ["Q1 2026", "Amendment"] })]} />,
  <FilingCard key="14" title="Q1 2026 report: X" filingRef={LDA_REF} parts={[{ label: "Income", value: "$1" }]} />,
];

describe("evidence component text colours", () => {
  it("every allowed text colour token is 4.5:1 or better against panel", () => {
    for (const name of TEXT_COLOURS) expect(contrast(token(name), token("panel")), `--${name} on --panel`).toBeGreaterThanOrEqual(4.5);
  });

  it("the components use only those tokens for text (never dim or rule)", () => {
    const used = new Set<string>();
    for (const sample of samples) {
      const { container } = renderWith(sample);
      container.querySelectorAll("[class]").forEach((el) => el.classList.forEach((c) => { if (c.startsWith("text-") && !SIZE_OR_ALIGN.test(c)) used.add(c.slice(5)); }));
      cleanup();
    }
    expect([...used].filter((c) => !TEXT_COLOURS.includes(c))).toEqual([]);
    expect(used.size).toBeGreaterThan(0);
  });

  it("every text-* class in the component source files is a size, an alignment or an allowed colour (conditional branches included)", () => {
    const dir = "components/evidence";
    const found = new Set<string>();
    const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    for (const f of files) {
      const src = readFileSync(`${dir}/${f}`, "utf8");
      for (const m of src.matchAll(/(?<![\w-])text-(\[[^\]\s]+\]|[a-z][a-z0-9-]*)/g)) found.add(`text-${m[1]}`);
      // on-light only ever sits on bone, in the same class string
      for (const m of src.matchAll(/"[^"]*text-on-light[^"]*"/g)) expect(m[0], f).toContain("bg-bone");
    }
    expect(contrast(token(ON_BONE), token("bone"))).toBeGreaterThanOrEqual(4.5);
    expect([...found].filter((c) => !SIZE_OR_ALIGN.test(c) && !TEXT_COLOURS.includes(c.slice(5)) && c !== `text-${ON_BONE}`)).toEqual([]);
    expect(found.size).toBeGreaterThan(0);
  });

  it("bone text sits on the rule-filled portrait slot at 4.5:1 or better", () => {
    expect(contrast(token("bone"), token("rule"))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("evidence blocks follow the panel design", () => {
  it("draw no bone box of their own: only a real button carries a 2px bone border", () => {
    for (const sample of samples) {
      const { container } = renderWith(sample);
      const boxed = [...container.querySelectorAll("[class]")].filter((el) => el.classList.contains("border-bone") && el.tagName !== "BUTTON");
      expect(boxed.map((e) => e.tagName)).toEqual([]);
      cleanup();
    }
  });
});
