// @vitest-environment jsdom
// CLAUDE.md "Credit and licence" (final review, Important 5): the app's about screen credits Latent Trace and its licences,
// and the workspace's top bar links to it.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import About from "@/app/about/page";
import { TopBar } from "@/components/workspace/TopBar";
import { expectNoAxeViolations } from "./evidence/helpers";

afterEach(cleanup);

describe("the about screen", () => {
  it("credits the Latent Trace toolkit, with a link to it and both licences", async () => {
    const { container } = render(<About />);
    expect(screen.getByRole("heading", { level: 1, name: /about second source/i })).toBeDefined();
    expect(screen.getByRole("link", { name: /latent trace toolkit/i }).getAttribute("href")).toBe("https://github.com/latentrace/toolkit");
    expect(screen.getByRole("link", { name: /apache license, version 2\.0/i }).getAttribute("href")).toBe("https://www.apache.org/licenses/LICENSE-2.0");
    expect(screen.getByRole("link", { name: /cc by 4\.0/i }).getAttribute("href")).toBe("https://creativecommons.org/licenses/by/4.0/");
    expect(screen.getByRole("link", { name: /back to search/i }).getAttribute("href")).toBe("/");
    await expectNoAxeViolations(container);
  });

  it("is reachable from the workspace's top bar", () => {
    render(<TopBar onAsk={() => {}} person="reporter" onPerson={() => {}} />);
    expect(screen.getByRole("link", { name: /^about$/i }).getAttribute("href")).toBe("/about");
  });
});
