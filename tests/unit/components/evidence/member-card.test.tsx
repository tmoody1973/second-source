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

  it("passes axe", async () => {
    const a = renderWith(<MemberCard {...base} />);
    await expectNoAxeViolations(a.container);
    cleanup();
    const b = renderWith(<MemberCard {...base} received={[]} moneyStatus="appointed_no_campaign_records" />);
    await expectNoAxeViolations(b.container);
  });
});
