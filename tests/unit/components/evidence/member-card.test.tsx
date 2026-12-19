// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MemberCard } from "@/components/evidence/MemberCard";
import type { MemberCardProps } from "@/lib/openui/evidence-schema";
import { CONGRESS_REF, FEC_REF, expectNoAxeViolations, renderWith, row } from "./helpers";

afterEach(cleanup);

const base: MemberCardProps = {
  member: { name: "Sen. Coons, Christopher A.", party: "D", state: "DE", chamber: "Senate", since: "2010" },
  committees: ["Committee on the Judiciary"],
  bills: [{ bill: "S. 1367", role: "Sponsor", status: "Introduced 2025-04-09", sourceRef: CONGRESS_REF }],
  received: [row({ from: "C00228296", to: "Sen. Coons", amountUsd: 3500, amountLabel: "contribution", filedBy: "campaign", sourceRef: FEC_REF })],
  moneyStatus: "has_campaign_records",
};

describe("MemberCard", () => {
  it("shows 'appointed; no campaign records' and never a $0 (data rule 6)", () => {
    const { container } = renderWith(<MemberCard {...base} received={[]} moneyStatus="appointed_no_campaign_records" />);
    expect(screen.getByText("appointed; no campaign records")).toBeTruthy();
    expect(container.textContent).not.toContain("$0");
  });

  it("does not draw received money for an appointed member even if rows are passed", () => {
    const { container } = renderWith(<MemberCard {...base} moneyStatus="appointed_no_campaign_records" />);
    expect(container.textContent).not.toContain("$3,500");
  });

  it("gives the portrait slot alt text with the member's name", () => {
    renderWith(<MemberCard {...base} member={{ ...base.member, portraitUrl: "https://unitedstates.github.io/images/congress/450x550/C001088.jpg" }} />);
    expect(screen.getByRole("img", { name: /Sen\. Coons, Christopher A\./ })).toBeTruthy();
  });

  it("draws no portrait from a url off the congress-legislators image host, so a model-written image cannot load (security review minor)", () => {
    const { container } = renderWith(<MemberCard {...base} member={{ ...base.member, portraitUrl: "https://tracker.example/pixel.gif?u=1" }} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("img", { name: /No portrait on record for Sen\. Coons, Christopher A\./ })).toBeTruthy();
  });

  it("names the member in the portrait slot when no portrait url exists", () => {
    renderWith(<MemberCard {...base} />);
    expect(screen.getByRole("img", { name: /No portrait on record for Sen\. Coons, Christopher A\./ })).toBeTruthy();
  });

  it("shows money received with its label and each bill with its record", () => {
    renderWith(<MemberCard {...base} />);
    expect(screen.getByText("$3,500")).toBeTruthy();
    expect(screen.getByText("contribution")).toBeTruthy();
    expect(screen.getByText("S. 1367")).toBeTruthy();
    expect(screen.getByText("Committee on the Judiciary")).toBeTruthy();
  });

  it("says no records found when a member has campaign records but none are on this map", () => {
    const { container } = renderWith(<MemberCard {...base} received={[]} />);
    expect(container.textContent).toContain("No records found");
    expect(container.textContent).not.toContain("$0");
  });

  it("draws the portrait slot as a rule-filled box when there is no portrait", () => {
    renderWith(<MemberCard {...base} />);
    expect(screen.getByRole("img", { name: /No portrait/ }).className).toContain("bg-rule");
  });

  it("writes sub-heads in mixed case at 13px semibold, per mockup 04, and adds no year to Money received", () => {
    renderWith(<MemberCard {...base} />);
    const h = screen.getByRole("heading", { name: "Money received" });
    expect(h.className).toContain("normal-case");
    expect(h.className).toContain("font-semibold");
    expect(h.className).toContain("text-[13px]");
  });

  it("uses a bill's sourceLabel as its link text", () => {
    renderWith(<MemberCard {...base} bills={[{ ...base.bills[0]!, sourceLabel: "Congress.gov S. 1367" }]} />);
    expect(screen.getByRole("link", { name: /Congress\.gov S\. 1367/ })).toBeTruthy();
  });

  it("passes axe with a portrait url", async () => {
    const { container } = renderWith(<MemberCard {...base} member={{ ...base.member, portraitUrl: "https://unitedstates.github.io/images/congress/450x550/C001088.jpg" }} />);
    await expectNoAxeViolations(container);
  });

  it("passes axe", async () => {
    const a = renderWith(<MemberCard {...base} />);
    await expectNoAxeViolations(a.container);
    cleanup();
    const b = renderWith(<MemberCard {...base} received={[]} moneyStatus="appointed_no_campaign_records" />);
    await expectNoAxeViolations(b.container);
  });
});
