// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { NearMatch } from "@/components/testing/NearMatch";
import { expectNoAxeViolations, FEC_REF, LDA_REF, renderTesting, stubTools } from "./helpers";

afterEach(cleanup);
const props = {
  investigationId: "11111111-1111-4111-8111-111111111111",
  a: { nodeId: "client:70608", label: "FIVETRAN INC.", detail: "Lobbying client, id 70608" },
  b: { nodeId: "fec_committee:C00694323", label: "FIVETRAN PAC", detail: "FEC committee C00694323" },
  sharedFields: ["Name"],
  differingFields: ["Filed id"],
  evidenceRefs: [LDA_REF, FEC_REF],
};

describe("NearMatch", () => {
  it("shows the evidence strength in the screen copy of decision 016", () => {
    const words = { both_filings_agree: "Both filings agree", one_filing: "One filing", name_only: "Name search only" } as const;
    for (const [evidence, text] of Object.entries(words) as [keyof typeof words, string][]) {
      const { unmount } = renderTesting(<NearMatch {...props} evidence={evidence} />);
      expect(screen.getByText(text)).toBeTruthy();
      unmount();
    }
  });

  it("shows both records, the shared and differing fields and the filings behind the suggestion; never merges", () => {
    renderTesting(<NearMatch {...props} evidence="both_filings_agree" />);
    expect(screen.getByText("FIVETRAN INC.")).toBeTruthy();
    expect(screen.getByText("FIVETRAN PAC")).toBeTruthy();
    expect(screen.getByText(/No shared ID/i)).toBeTruthy();
    expect(screen.getByText("Name")).toBeTruthy();
    expect(screen.getByText("Filed id")).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(2); // the filings behind it
  });

  it.each([["Confirm", "confirm"], ["Reject", "reject"], ["Leave open", "open"]])("%s calls resolve_near_match with decision %s", async (name, decision) => {
    const { tools, calls } = stubTools({ resolve_near_match: () => ({ ok: true }) });
    renderTesting(<NearMatch {...props} evidence="one_filing" />, tools);
    fireEvent.click(screen.getByRole("button", { name }));
    await waitFor(() => expect(calls).toHaveBeenCalledTimes(1));
    expect(calls).toHaveBeenCalledWith("resolve_near_match", {
      investigationId: props.investigationId, a: "client:70608", b: "fec_committee:C00694323", decision, evidenceRefs: [LDA_REF, FEC_REF],
    });
    expect(await screen.findByText(`Your answer is saved: ${name === "Leave open" ? "left open" : decision === "confirm" ? "confirmed as the same" : "kept separate"}.`)).toBeTruthy();
  });

  it("a tool error shows the server's plain message once, with no prefix, and keeps the buttons (Task 30b, c)", async () => {
    const said = "You already answered this pair on this map: not the same. That answer stays; it cannot be changed.";
    const { tools } = stubTools({ resolve_near_match: () => { throw new Error(said); } });
    renderTesting(<NearMatch {...props} evidence="name_only" />, tools);
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect((await screen.findByRole("alert")).textContent).toBe(said);
    expect(screen.getByRole("button", { name: "Confirm" })).toBeTruthy();
  });

  it("an error with no words of its own says the answer could not be saved", async () => {
    const { tools } = stubTools({ resolve_near_match: () => { throw "nothing"; } });
    renderTesting(<NearMatch {...props} evidence="name_only" />, tools);
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Your answer could not be saved. Try again.");
  });

  it("has no axe violations", async () => {
    const { container } = renderTesting(<NearMatch {...props} evidence="both_filings_agree" />);
    await expectNoAxeViolations(container);
  });
});
