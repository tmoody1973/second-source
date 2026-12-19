// @vitest-environment jsdom
// Task 30b (i): a shared copy saves no work log, so its walkthrough says so plainly; a live map's does not.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WalkDialog } from "@/components/learn/WalkDialog";
import { DEFAULT_PERSON } from "@/lib/openui/persons-core";
import { initialState } from "@/lib/workspace/investigation";
import { startWork } from "@/lib/workspace/work-log";

afterEach(cleanup);

describe("Walk me through this on a shared copy", () => {
  it("says the work log was not saved with this copy", () => {
    render(<WalkDialog inv={initialState(DEFAULT_PERSON)} question="Who lobbied on H.R. 4346?" onClose={() => {}} savedCopy />);
    expect(screen.getByText("The work log was not saved with this copy, so this walkthrough cannot say whether the search read every form.")).toBeTruthy();
  });

  it("says nothing of the kind on a live map, which has its work log", () => {
    render(<WalkDialog inv={{ ...initialState(DEFAULT_PERSON), work: startWork("q") }} question="q" onClose={() => {}} />);
    expect(document.querySelector("[data-no-work-log]")).toBeNull();
  });
});
