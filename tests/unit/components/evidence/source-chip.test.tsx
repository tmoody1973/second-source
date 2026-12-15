// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SourceChip } from "@/components/evidence/SourceChip";
import { FEC_REF, FEC_URL, LDA_REF, LDA_URL, expectNoAxeViolations, renderWith } from "./helpers";

afterEach(cleanup);

describe("SourceChip", () => {
  it("links to the url the stored record carries, in a new tab", () => {
    renderWith(<SourceChip sourceRef={LDA_REF} label="LDA filing" date="2025-03-04" />);
    const a = screen.getByRole("link", { name: /LDA filing/ });
    expect(a.getAttribute("href")).toBe(LDA_URL);
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("never sends an FEC record to lda.gov (the mockup 01 slip)", () => {
    renderWith(<SourceChip sourceRef={FEC_REF} label="FEC filing" />);
    const href = screen.getByRole("link", { name: /FEC filing/ }).getAttribute("href");
    expect(href).toBe(FEC_URL);
    expect(href).not.toContain("lda.gov");
  });

  it("builds nothing from the ref when the lookup has no record: plain text and a notice, no link", () => {
    renderWith(<SourceChip sourceRef={FEC_REF} label="FEC filing" />, {});
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("FEC filing")).toBeTruthy();
    expect(screen.getByText("Record link not available")).toBeTruthy();
  });

  it.each(["", "   ", "javascript:alert(1)", "not a url"])("treats a stored url of %j as unavailable", (url) => {
    renderWith(<SourceChip sourceRef={LDA_REF} label="LDA filing" />, { [LDA_REF]: url });
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Record link not available")).toBeTruthy();
  });

  it("a raw ref as its label shows as LDA · <first 8 of the id>; the full ref stays in title and accessible name, the href unchanged", () => {
    renderWith(<SourceChip sourceRef={LDA_REF} label={LDA_REF} />);
    const a = screen.getByRole("link", { name: /^LDA · 0200656a.*lda:0200656a-c22b-464c-a506-6fe1932e4dde/ });
    expect(a.textContent).toContain("LDA · 0200656a");
    expect(a.textContent).not.toContain("c22b");
    expect(a.getAttribute("title")).toBe(LDA_REF);
    expect(a.getAttribute("href")).toBe(LDA_URL);
    expect(a.className).toContain("font-mono");
  });

  it("the short form holds unlinked too, and for other sources; a written label is kept as written", () => {
    renderWith(<SourceChip sourceRef={FEC_REF} label={FEC_REF} />, {});
    expect(screen.getByText("FEC · 40110202").getAttribute("title")).toBe(FEC_REF);
    cleanup();
    renderWith(<SourceChip sourceRef={LDA_REF} label="LDA filing" />);
    expect(screen.getByRole("link", { name: /LDA filing/ }).textContent).toContain("LDA filing");
  });

  it("marks a tentative source in words", () => {
    renderWith(<SourceChip sourceRef={LDA_REF} label="LDA filing" tier="tentative" />);
    expect(screen.getByText("tentative")).toBeTruthy();
  });

  it("passes axe, linked and unlinked", async () => {
    const a = renderWith(<SourceChip sourceRef={LDA_REF} label="LDA filing" date="2025-03-04" />);
    await expectNoAxeViolations(a.container);
    cleanup();
    const b = renderWith(<SourceChip sourceRef={LDA_REF} label="LDA filing" />, {});
    await expectNoAxeViolations(b.container);
  });
});
