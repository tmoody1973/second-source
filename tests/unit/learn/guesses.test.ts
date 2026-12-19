// Task 32b: the GUESS screen's three buttons come from the real count, and the right one is not always the middle button.
import { describe, expect, it } from "vitest";
import { verdict } from "@/lib/learn/verdict";
import { guessesFor, roughly } from "@/lib/learn/words";

const close = (n: number, g: number) => verdict({ count: { names: n } } as never, g).includes("Close");

describe("guessesFor", () => {
  it("gives three rising answers, exactly one of them close to the count, for every count from 1 to 3,000", () => {
    for (let n = 1; n <= 3000; n++) {
      const g = guessesFor(n).map((x) => x.value);
      expect(g, `n=${n}`).toHaveLength(3);
      expect(g[0]! < g[1]! && g[1]! < g[2]!, `n=${n}: ${g.join(", ")}`).toBe(true);
      expect(g.filter((x) => close(n, x)), `n=${n}: ${g.join(", ")}`).toHaveLength(1);
    }
  });

  it("puts the right answer in each of the three places across counts, not always the middle", () => {
    const places = new Set<number>();
    for (let n = 1; n <= 60; n++) places.add(guessesFor(n).findIndex((x) => close(n, x.value)));
    expect([...places].sort()).toEqual([0, 1, 2]);
  });

  it("labels each answer the way a person says it", () => {
    expect(guessesFor(1).map((x) => x.label)).toEqual(["About 1", "About 4", "About 15"]);
    expect(guessesFor(39).map((x) => x.value)).toContain(40);
    expect(roughly(1234)).toBe(1250);
  });
});
