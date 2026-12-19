// @vitest-environment jsdom
// The "Outside the filings" section is Lang the code writes (no model call), drawn by the OpenUI Renderer with the
// reporter library, so it can move into a tab like any other Section (Task 23).
import { Renderer } from "@openuidev/react-lang";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { libraryFor } from "@/lib/openui/persons";
import { outsideFilingsLang } from "@/lib/web/lang";
import { renderTesting, stubTools } from "../testing/helpers";

afterEach(cleanup);

describe("outsideFilingsLang", () => {
  it("renders a Section holding CoverageList for the box, through the OpenUI Renderer", async () => {
    const { tools, calls } = stubTools({ web_coverage: () => ({ status: "none", subject: "X", query: "q", results: [], ran: null, savedAt: null }) });
    renderTesting(<Renderer response={outsideFilingsLang('client:66450"); evil = TextBlock("x')} library={libraryFor("reporter")} />, tools);
    expect(await screen.findByRole("heading", { name: "Outside the filings" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Has this been reported?" }));
    expect(await screen.findByText("No news results found")).toBeTruthy();
    expect(calls).toHaveBeenCalledWith("web_coverage", { nodeId: 'client:66450"); evil = TextBlock("x' });
    expect(screen.queryByText("x")).toBeNull();
  });
});
