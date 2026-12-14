import { describe, expect, it } from "vitest";
import { PyFloat, bisectLeft, fmean, fold, fsum, median, num, percentile, pyFixed, pyFloat, pyG, pyStrRepr, q, tokens } from "@/lib/hunts/common";

// Every expected string below was printed by `python3 -I -c "print(repr(x))"` (or "%g" / "%.Nf" % x).
describe("pyFloat reproduces Python repr(float)", () => {
  const cases: readonly [number, string][] = [
    [0.125, "0.125"], [110000, "110000.0"], [1e-5, "1e-05"], [0.00012, "0.00012"], [1.5e16, "1.5e+16"],
    [-2.5, "-2.5"], [1e16, "1e+16"], [1e15, "1000000000000000.0"], [9999999999999998, "9999999999999998.0"],
    [0.0001, "0.0001"], [-0, "-0.0"], [0, "0.0"], [5, "5.0"], [1e22, "1e+22"],
    [1.7976931348623157e308, "1.7976931348623157e+308"], [5e-324, "5e-324"], [0.1, "0.1"],
    [1 / 3, "0.3333333333333333"], [2.5e-5, "2.5e-05"], [123456789.123, "123456789.123"], [1e-7, "1e-07"],
    [NaN, "nan"], [Infinity, "inf"], [-Infinity, "-inf"],
  ];
  it.each(cases)("%s -> %s", (x, want) => expect(pyFloat(x)).toBe(want));
});

describe("pyG reproduces Python %g", () => {
  const cases: readonly [number, string][] = [
    [1e-5, "1e-05"], [0.0001, "0.0001"], [123456, "123456"], [1234567, "1.23457e+06"], [1e16, "1e+16"],
    [0.5, "0.5"], [80000, "80000"], [1.5e10, "1.5e+10"], [100000, "100000"], [999999.5, "1e+06"],
    [12345.678901, "12345.7"], [Infinity, "inf"], [1234565, "1.23456e+06"], [0.00012345675, "0.000123457"],
    [1e-300, "1e-300"], [5e-324, "4.94066e-324"],
  ];
  it.each(cases)("%s -> %s", (x, want) => expect(pyG(x)).toBe(want));
});

describe("pyFixed reproduces Python %.Nf (ties go to even, JS toFixed would round up)", () => {
  it("matches the values Python printed", () => {
    expect([pyFixed(0.125, 2), pyFixed(0.0625, 3), pyFixed(0.25, 1), pyFixed(0.35, 1)]).toEqual(["0.12", "0.062", "0.2", "0.3"]);
    expect([pyFixed(2.5, 0), pyFixed(97.5, 0), pyFixed(0.5, 0), pyFixed(0.05, 1), pyFixed(2.0005, 3)]).toEqual(["2", "98", "0", "0.1", "2.001"]);
    expect([pyFixed(1e-7, 2), pyFixed(-0.001, 2), pyFixed(-4.875, 1, true), pyFixed(3.05, 1, true)]).toEqual(["0.00", "-0.00", "-4.9", "+3.0"]);
    expect(pyFixed(1e22, 1)).toBe("10000000000000000000000.0");
  });
});

describe("pyStrRepr and q (json.dumps sort_keys)", () => {
  it("repr picks quotes and escapes like Python", () => {
    expect(pyStrRepr("INVARIANT LLC")).toBe("'INVARIANT LLC'");
    expect(pyStrRepr("O'Brien & Co")).toBe(`"O'Brien & Co"`);
    expect(pyStrRepr('say "hi"')).toBe(`'say "hi"'`);
    expect(pyStrRepr(`both ' and "`)).toBe(`'both \\' and "'`);
    expect(pyStrRepr("tab\there")).toBe("'tab\\there'");
    expect(pyStrRepr("café 😀")).toBe("'café 😀'");
    expect(pyStrRepr("nul\x00")).toBe("'nul\\x00'");
    expect(pyStrRepr("\u200bz")).toBe("'\\u200bz'");
    expect(pyStrRepr("a\u00a0b")).toBe("'a\\xa0b'");
  });
  it("q sorts keys, uses ', ' and ': ', escapes to ASCII and keeps floats floats", () => {
    expect(q({ z: 1, a: new PyFloat(2), k: 50, s: 'café 😀 "q" \n \x7f \x1f/', t: new PyFloat(3.5), b: new PyFloat(1e-5) })).toBe(
      '{"a": 2.0, "b": 1e-05, "k": 50, "s": "caf\\u00e9 \\ud83d\\ude00 \\"q\\" \\n \\u007f \\u001f/", "t": 3.5, "z": 1}',
    );
  });
});

describe("Python helper ports", () => {
  it("num follows float(str(v).replace(',', '').strip())", () => {
    expect([num("1,234.5"), num(" 7 "), num("1_0"), num("1e3"), num(".5"), num(null), num(undefined)]).toEqual([1234.5, 7, 10, 1000, 0.5, null, null]);
    expect([num(""), num("abc"), num("1__0"), num("0x10"), num("--1")]).toEqual([null, null, null, null, null]);
    expect(num("inf")).toBe(Infinity);
    expect(num("-Infinity")).toBe(-Infinity);
    expect(Number.isNaN(num("NaN"))).toBe(true);
  });
  it("percentile, median, fsum, fmean, bisect, fold, tokens", () => {
    expect(percentile([1, 2, 3, 4], 95)).toBeCloseTo(3.85, 12);
    expect(percentile([], 50)).toBe(0);
    expect(percentile([5, 9], 0)).toBe(5);
    expect([median([3, 1, 2]), median([4, 1, 2, 3])]).toEqual([2, 2.5]);
    expect(fsum([0.1, 0.2, 0.3, -0.6, 1e100, -1e100])).toBe(2.7755575615628914e-17);
    expect(fsum(Array(10).fill(0.1))).toBe(1);
    expect(fmean([1, 2, 4])).toBeCloseTo(7 / 3, 15);
    expect([bisectLeft([1, 2, 2, 3], 2), bisectLeft([1, 2], 9), bisectLeft([1, 2], 0)]).toEqual([1, 2, 0]);
    expect([fold(0.125), fold(4), fold(0), fold(-1)]).toEqual([8, 4, Infinity, Infinity]);
    expect(tokens("Acme-AI, 2026!")).toEqual(["acme", "ai", "2026"]);
  });
});
