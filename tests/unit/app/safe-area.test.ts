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

/** One element that sits at a screen edge: the first line after `after` that matches `line` must hold every token in `has`. */
type Pin = { file: string; after?: string; line: RegExp; has: readonly string[] };
const L = "env(safe-area-inset-left)";
const R = "env(safe-area-inset-right)";
const B = "env(safe-area-inset-bottom)";
const PINS: readonly Pin[] = [
  // The walkthrough (its dialog, WalkDialog, is `fixed inset-0` around it, so /learn and the dialog share one set of insets).
  { file: "components/learn/Walkthrough.tsx", line: /^const SIDE =/, has: [L, R] },
  { file: "components/learn/Walkthrough.tsx", line: /^export const SIDE_WIDE =/, has: [L, R] },
  { file: "components/learn/Walkthrough.tsx", line: /<header className/, has: ["${SIDE}"] },
  { file: "components/learn/Walkthrough.tsx", line: /<nav aria-label="Steps"/, has: ["${SIDE_WIDE}"] },
  { file: "components/learn/Walkthrough.tsx", line: /<footer className/, has: [B, "${SIDE_WIDE}", "sticky bottom-0"] },
  { file: "components/learn/WalkDialog.tsx", line: /data-no-work-log/, has: ["${SIDE_WIDE}"] },
  // The expanded panel: `fixed`, inset from every edge.
  { file: "components/workspace/Workspace.tsx", line: /panel-expand-in fixed/, has: [L, R, B] },
  // The picker over the map (padded all round), and its room for the peeking sheet.
  { file: "components/workspace/ActPicker.tsx", line: /className="absolute inset-0 z-10/, has: [L, R] },
  { file: "components/workspace/ActPicker.tsx", line: /clearSheet \? \{ paddingBottom/, has: ["SHEET_PEEK_CSS"] },
  // The phone top bar and its menu panel, and the sheet's handle row and body.
  { file: "components/workspace/TopBar.tsx", after: "function PhoneTopBar", line: /<header className/, has: [L, R] },
  { file: "components/workspace/PhoneMenu.tsx", line: /absolute top-full/, has: [L, R] },
  { file: "components/workspace/BottomSheet.tsx", line: /h-14 w-full/, has: [L, R] },
  { file: "components/workspace/BottomSheet.tsx", line: /id=\{bodyId\}/, has: [L, R, B] },
];
const EDGE = new Set(PINS.map((p) => p.file));
const lineOf = (pin: Pin): string => {
  const text = read(pin.file);
  const lines = text.slice(pin.after ? text.indexOf(pin.after) : 0).split("\n");
  return lines.find((l) => pin.line.test(l)) ?? "";
};
/** Fixed/sticky that touch no screen edge, or paint nothing a person reads. */
const NOT_AT_AN_EDGE: Record<string, string> = {
  "components/learn/WalkDialog.tsx": "fixed inset-0 scroll container; its content (Walkthrough) carries the insets",
  "components/workspace/PanelSlot.tsx": "fixed inset-0 backdrop: a dimmed wash, no text or controls",
  "components/evidence/committee-board/Table.tsx": "sticky left-0 inside the board's own scroll box, not the screen",
};

const files = [...walk("components"), ...walk("app")].filter((f) => /\b(fixed|sticky)\b/.test(read(f).replace(/(^|\s)\/\/.*$/gm, "$1")));
const rel = (f: string) => f.split("\\").join("/");

describe("safe areas: fixed and sticky elements", () => {
  it("every file with a fixed or sticky class is accounted for (a new one must be added here on purpose)", () => {
    const known = new Set([...EDGE, ...Object.keys(NOT_AT_AN_EDGE)]);
    expect(files.map(rel).filter((f) => !known.has(f))).toEqual([]);
  });

  for (const pin of PINS) {
    it(`${pin.file}: ${pin.line.source} declares ${pin.has.join(", ")}`, () => {
      const line = lineOf(pin);
      expect(line, "the element's line was not found").not.toBe("");
      for (const token of pin.has) expect(line, token).toContain(token);
    });
  }
});
