import { describe, expect, it } from "vitest";
import { isBuilt, libraryFor, PERSONS, PERSON_LABELS } from "@/lib/openui/persons";
import { libraryForCheck, libraryForPrompt } from "@/lib/openui/prompt-library";

const names = (p: Parameters<typeof libraryFor>[0]) => Object.keys(libraryFor(p).components);

describe("libraryFor", () => {
  it("the reporter library has the map, evidence, testing, CallSheet and layout components", () => {
    const n = names("reporter");
    for (const c of ["MapNode", "MapLink", "MapCanvas", "StatTile", "Ledger", "LeadCard", "CheckSteps", "CallSheet", "Stack", "Panel", "TextBlock", "CoverageList"]) expect(n).toContain(c);
  });

  it("CoverageList is drawn from code-written Lang only: no prompt library lists it", () => {
    for (const scope of ["full", "panel", "map"] as const) expect(Object.keys(libraryForPrompt("reporter", scope).components)).not.toContain("CoverageList");
  });

  it("BillTimeline is drawn by every person's library and checked as the server's, but no prompt library lists it", () => {
    for (const p of ["everyone", "reporter", "broadcast"] as const) {
      expect(names(p)).toContain("BillTimeline");
      for (const scope of ["full", "panel"] as const) {
        expect(Object.keys(libraryForPrompt(p, scope).components)).not.toContain("BillTimeline");
        expect(Object.keys(libraryForCheck(p, scope).components)).toContain("BillTimeline");
      }
    }
  });

  // Rules review I4: a trust badge is the server's. No prompt offers one; the check library still knows them, so a model's badge
  // is dropped by name (model_wrote_badge), never as an unknown component.
  it("TierChip and VerdictChip are in no prompt library, and in the reporter's check library", () => {
    for (const p of ["everyone", "reporter", "broadcast"] as const) {
      for (const scope of ["full", "panel"] as const) {
        for (const c of ["TierChip", "VerdictChip"]) expect(Object.keys(libraryForPrompt(p, scope).components)).not.toContain(c);
      }
    }
    for (const c of ["TierChip", "VerdictChip"]) expect(Object.keys(libraryForCheck("reporter", "panel").components)).toContain(c);
  });

  it("the broadcast library has no input components and no editor", () => {
    const n = names("broadcast");
    for (const c of ["AskBox", "PersonSwitch", "EntityPicker", "NearMatch", "CheckSteps", "LeadCard", "CallSheet", "CoverageList"]) expect(n).not.toContain(c);
    for (const c of ["MapNode", "MapLink", "MapCanvas", "StatTile", "Stack", "Panel"]) expect(n).toContain(c);
  });

  it("the broadcast evidence entries are the large variants, not the reporter ones", () => {
    const [r, b] = [libraryFor("reporter").components, libraryFor("broadcast").components];
    for (const c of ["StatTile", "Ledger", "Timeline", "FilingCard", "NoRecords"]) {
      expect(b[c]?.component).toBeDefined();
      expect(b[c]?.component).not.toBe(r[c]?.component);
    }
  });

  it("student, advocacy and company return the reporter library in Phase 1, and are marked not built", () => {
    for (const p of ["student", "advocacy", "company"] as const) {
      expect(libraryFor(p)).toBe(libraryFor("reporter"));
      expect(isBuilt(p)).toBe(false);
    }
    expect(isBuilt("reporter")).toBe(true);
    expect(isBuilt("broadcast")).toBe(true);
  });

  it("names the six people, Everyone first", () => {
    expect(PERSONS.map((p) => PERSON_LABELS[p])).toEqual(["Everyone", "Reporter", "Student", "Advocacy", "Company", "Broadcast"]);
  });

  it("Everyone is built and draws with the reporter's components (only its words differ, Task 31)", () => {
    expect(isBuilt("everyone")).toBe(true);
    expect(libraryFor("everyone")).toBe(libraryFor("reporter"));
  });
});
