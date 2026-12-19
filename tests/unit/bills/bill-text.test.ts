import { describe, expect, it } from "vitest";
import { billText, MAX_TEXT_CHARS, textHash } from "../../../scripts/bills/bill-text.mjs";

const t = (title: string, titleType: string, isPopular = false) => ({ title, titleType, isPopular });

describe("billText: what one bill's meaning vector is made from", () => {
  it("puts popular titles first, then the display title, short titles, official titles, then its number and Congress (a case-only repeat once)", () => {
    const text = billText({ congress: 117, type: "hr", number: 4346 }, [
      t("Making appropriations for Legislative Branch for the fiscal year ending September 30, 2022, and for other purposes.", "Official Title as Introduced"),
      t("Chips and Science Act", "Display Title"),
      t("CHIPS Act of 2022", "Short Titles as Enacted for portions of this bill"),
      t("CHIPS and Science Act", "Popular Titles", true),
    ]);
    expect(text).toBe(
      "CHIPS and Science Act. CHIPS Act of 2022. Making appropriations for Legislative Branch for the fiscal year ending September 30, 2022, and for other purposes. H.R. 4346, 117th Congress.",
    );
  });

  it("drops a title that repeats another in case or spacing", () => {
    const text = billText({ congress: 118, type: "s", number: 5 }, [t("Laken Riley Act", "Display Title"), t("laken  riley act", "Short Title(s) as Introduced")]);
    expect(text).toBe("Laken Riley Act. S. 5, 118th Congress.");
  });

  it("stops before MAX_TEXT_CHARS on a title boundary, keeping the first titles whole and always the number", () => {
    const many = Array.from({ length: 80 }, (_, i) => t(`Division ${i} Short Title Act of 2024`, "Short Titles as Enacted for portions of this bill"));
    const text = billText({ congress: 118, type: "hr", number: 815 }, [t("Protecting Americans from Foreign Adversary Controlled Applications Act", "Popular Titles", true), ...many]);
    expect(text.length).toBeLessThanOrEqual(MAX_TEXT_CHARS);
    expect(text.startsWith("Protecting Americans from Foreign Adversary Controlled Applications Act. Division 0 Short Title Act of 2024.")).toBe(true);
    expect(text.endsWith(" H.R. 815, 118th Congress.")).toBe(true);
    expect(text).not.toMatch(/Division 79/);
  });

  it("cuts one over-long first title at a word, so no bill embeds as its number alone", () => {
    const text = billText({ congress: 117, type: "hr", number: 1 }, [t(`To ${"provide for things ".repeat(200)}`, "Official Title as Introduced")]);
    expect(text.length).toBeLessThanOrEqual(MAX_TEXT_CHARS);
    expect(text).toMatch(/^To provide for things/);
    expect(text).toMatch(/\.\.\. H\.R\. 1, 117th Congress\.$/);
  });

  it("hashes the text with the model, so a changed title or model embeds again", () => {
    expect(textHash("a", "m@512")).toBe(textHash("a", "m@512"));
    expect(textHash("a", "m@512")).not.toBe(textHash("b", "m@512"));
    expect(textHash("a", "m@512")).not.toBe(textHash("a", "m@256"));
  });
});
