// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CallSheet } from "@/components/outputs/CallSheet";
import { expectNoAxeViolations, LDA_REF, LDA_REF_2, LDA_URL, LDA_URL_2, renderWith } from "./evidence/helpers";

afterEach(cleanup);
const contacts = [
  {
    name: "DLA PIPER LLP (US)",
    role: "Registrant on the filing",
    facts: [
      { text: "Registered FANUC AMERICA CORPORATION as a client, posted 2026-01-15", sourceRef: LDA_REF },
      { text: "Listed on a second registration, posted 2026-02-13", sourceRef: LDA_REF_2 },
    ],
    phone: "202-555-0100",
    phoneSourceRef: LDA_REF,
  },
  { name: "No records contact", role: "Press office", facts: [] },
];

describe("CallSheet", () => {
  it("every fact row links to its own filing", () => {
    renderWith(<CallSheet contacts={contacts} />);
    const links = screen.getAllByRole("link");
    const hrefs = links.map((a) => a.getAttribute("href"));
    expect(hrefs).toContain(LDA_URL);
    expect(hrefs).toContain(LDA_URL_2);
    expect(screen.getAllByRole("listitem").filter((li) => li.getAttribute("data-fact") !== null)).toHaveLength(2);
  });

  it("does not render a contact whose facts array is empty", () => {
    renderWith(<CallSheet contacts={contacts} />);
    expect(screen.queryByText("No records contact")).toBeNull();
    expect(screen.getByText("DLA PIPER LLP (US)")).toBeTruthy();
  });

  it("shows a phone number only when a record backs it", () => {
    const noRef = [{ ...contacts[0]!, phoneSourceRef: undefined }];
    const { unmount } = renderWith(<CallSheet contacts={noRef} />);
    expect(screen.queryByText(/202-555-0100/)).toBeNull();
    unmount();
    renderWith(<CallSheet contacts={contacts} />);
    expect(screen.getByText(/202-555-0100/)).toBeTruthy();
  });

  it("says no records found when no contact has a record-backed fact", () => {
    renderWith(<CallSheet contacts={[contacts[1]!]} />);
    expect(screen.getByText(/no records found/i)).toBeTruthy();
  });

  it("has no axe violations", async () => {
    const { container } = renderWith(<CallSheet contacts={contacts} />);
    await expectNoAxeViolations(container);
  });
});
