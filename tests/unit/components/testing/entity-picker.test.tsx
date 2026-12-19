// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { EntityPicker } from "@/components/controls/EntityPicker";
import { readCsv } from "@/lib/hunts/csv";
import type { EntityPickerProps } from "@/lib/openui/testing-schema";
import { expectNoAxeViolations, renderTesting } from "./helpers";

afterEach(cleanup);
const IDS = ["70608", "73516", "76086"];
let candidates: EntityPickerProps["candidates"];

// The three Fivetran clients as the recorded filings file them: three client ids, three spellings.
beforeAll(async () => {
  const rows = await readCsv("tests/fixtures/answer-key/filings.csv.gz");
  candidates = IDS.map((id) => {
    const r = rows.find((x) => x.client_id === id);
    if (!r) throw new Error(`client ${id} not in the fixture`);
    return { nodeId: `client:${id}`, label: r.client_name as string, detail: `Client id ${id}`, sourceRef: `lda:${r.filing_uuid}` as const };
  });
}, 60_000);

describe("EntityPicker (Review Focus 2)", () => {
  it("lists three Fivetran client ids as three choices, each with its filed name and id, and no merged label", () => {
    const { container } = renderTesting(<EntityPicker name="Fivetran" candidates={candidates} selectedId={undefined} onSelect={() => {}} />);
    expect(candidates.map((c) => c.label)).toEqual(["FIVETRAN INC.", "FIVETRAN, INC.", "FIVETRAN"]);
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    for (const id of IDS) expect(screen.getByText(`Client id ${id}`)).toBeTruthy();
    expect(container.textContent).not.toMatch(/\(3\)|merged|combined|all three|same company/i);
  });

  it("choosing one calls onSelect with that node id only", () => {
    const onSelect = vi.fn();
    renderTesting(<EntityPicker name="Fivetran" candidates={candidates} selectedId={undefined} onSelect={onSelect} />);
    fireEvent.click(screen.getAllByRole("radio")[1] as HTMLElement);
    expect(onSelect).toHaveBeenCalledWith("client:73516");
  });

  it("no candidates says no records found and offers nothing to choose", () => {
    renderTesting(<EntityPicker name="Fivetran" candidates={[]} selectedId={undefined} onSelect={() => {}} />);
    expect(screen.getByText(/no records found/i)).toBeTruthy();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it("has no axe violations", async () => {
    const { container } = renderTesting(<EntityPicker name="Fivetran" candidates={candidates} selectedId="client:70608" onSelect={() => {}} />);
    await expectNoAxeViolations(container);
  });
});
