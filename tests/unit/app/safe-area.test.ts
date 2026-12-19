// Phone plan Task 4: anything fixed or sticky at a screen edge keeps clear of the notch, the rounded corners and the home bar.
// Chromium cannot show a non-zero inset, so this reads the source: every `fixed`/`sticky` class in components/ and app/ must be
// named below, with the file that declares `env(safe-area-inset-*)` for it (or the reason it touches no edge).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(p) ? [p] : [];
  });

/** file -> what keeps its fixed/sticky element off the screen edge. `insets` are the sides the file must declare. */
const EDGE: Record<string, { insets: readonly ("left" | "right" | "bottom")[]; in?: string }> = {
  // The walkthrough's page and its dialog (WalkDialog is `fixed inset-0`; the padding lives in the Walkthrough it wraps, so the
  // /learn page gets it too and nothing is padded twice).
  "components/learn/Walkthrough.tsx": { insets: ["left", "right", "bottom"] },
  // The expanded panel: `fixed inset-x-6 top-6 bottom-6`.
  "components/workspace/Workspace.tsx": { insets: ["left", "right", "bottom"] },
  // The picker over the map: `absolute inset-0` in the map area, padded p-6.
  "components/workspace/ActPicker.tsx": { insets: ["left", "right"] },
};
/** Fixed/sticky that touch no screen edge, or paint nothing a person reads. */
const NOT_AT_AN_EDGE: Record<string, string> = {
  "components/learn/WalkDialog.tsx": "fixed inset-0 scroll container; its content (Walkthrough) carries the insets",
  "components/workspace/PanelSlot.tsx": "fixed inset-0 backdrop: a dimmed wash, no text or controls",
  "components/evidence/committee-board/Table.tsx": "sticky left-0 inside the board's own scroll box, not the screen",
};

const files = [...walk("components"), ...walk("app")].filter((f) => /\b(fixed|sticky)\b/.test(read(f).replace(/\/\/.*$/gm, "")));
const rel = (f: string) => f.split("\\").join("/");

describe("safe areas: fixed and sticky elements", () => {
  it("every file with a fixed or sticky class is accounted for (a new one must be added here on purpose)", () => {
    const known = new Set([...Object.keys(EDGE), ...Object.keys(NOT_AT_AN_EDGE)]);
    expect(files.map(rel).filter((f) => !known.has(f))).toEqual([]);
  });

  for (const [file, { insets }] of Object.entries(EDGE)) {
    it(`${file} declares env(safe-area-inset-${insets.join("), env(safe-area-inset-")})`, () => {
      const text = read(file);
      for (const side of insets) expect(text, side).toContain(`env(safe-area-inset-${side})`);
    });
  }

  it("the sheet's own text keeps clear of the sides and the bottom in landscape", () => {
    const text = read("components/workspace/BottomSheet.tsx");
    for (const side of ["left", "right", "bottom"]) expect(text, side).toContain(`env(safe-area-inset-${side})`);
  });
});
