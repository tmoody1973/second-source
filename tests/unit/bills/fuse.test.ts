import { describe, expect, it } from "vitest";
import { fuse, type Ranked } from "@/lib/bills/search";

const h = (id: string, match: Ranked["match"], enacted = false): Ranked => {
  const m = /^([a-z]+)(\d+)-(\d+)$/.exec(id)!;
  return { type: m[1]!, number: Number(m[2]), congress: Number(m[3]), matchedTitle: id, match, enacted };
};
const ids = (r: readonly Ranked[]) => r.map((x) => `${x.type}${x.number}-${x.congress}`);

describe("fuse: reciprocal rank fusion of the word list and the meaning list", () => {
  it("with no meaning list, keeps the word order exactly (the word search alone is unchanged)", () => {
    const words = [h("hr1-117", "exact"), h("s5-119", "all_words"), h("hr9-118", "some_words"), h("s2-117", "some_words")];
    expect(ids(fuse(words, []))).toEqual(ids(words));
  });

  it("with no word list, keeps the meaning order", () => {
    const meaning = [h("s4875-118", "meaning"), h("hr9551-118", "meaning"), h("s1367-119", "meaning")];
    expect(ids(fuse([], meaning))).toEqual(ids(meaning));
  });

  it("ranks a bill both lists hold above one only one list puts first", () => {
    const words = [h("hr564-119", "some_words"), h("s153-119", "some_words"), h("hr7521-118", "some_words")];
    const meaning = [h("hr8000-119", "meaning"), h("hr7521-118", "meaning")];
    const r = fuse(words, meaning);
    expect(ids(r)[0]).toBe("hr7521-118");
    expect(r[0]!.match).toBe("some_words"); // a bill on both lists keeps what its titles hold
  });

  it("keeps an exact title match first even when meaning ranks it nowhere", () => {
    const words = [h("hr4346-117", "exact", true), h("s2228-118", "all_words")];
    const meaning = [h("s2228-118", "meaning"), h("hr2617-117", "meaning")];
    expect(ids(fuse(words, meaning))).toEqual(["hr4346-117", "s2228-118", "hr2617-117"]);
  });

  it("keeps one-title-holds-every-word matches ahead of anything meaning finds, in word order", () => {
    const words = [h("hr564-119", "all_words"), h("s153-119", "all_words"), h("hr7521-118", "some_words")];
    const meaning = [h("hr503-118", "meaning"), h("hr7521-118", "meaning")];
    expect(ids(fuse(words, meaning))).toEqual(["hr564-119", "s153-119", "hr7521-118", "hr503-118"]);
  });

  it("breaks a tie toward the enacted law, then the later Congress", () => {
    const meaning = [h("hr1-117", "meaning")];
    const words = [h("hr2-118", "some_words")];
    // Both score 1/61: the enacted one first, else the later Congress.
    expect(ids(fuse(words, [h("hr1-117", "meaning", true)]))).toEqual(["hr1-117", "hr2-118"]);
    expect(ids(fuse(words, meaning))).toEqual(["hr2-118", "hr1-117"]);
  });

  it("lists each bill once, never merging two bills that share a number in different Congresses", () => {
    const r = fuse([h("s1367-119", "exact"), h("s1367-118", "some_words")], [h("s1367-118", "meaning"), h("s1367-119", "meaning")]);
    expect(ids(r)).toEqual(["s1367-119", "s1367-118"]);
  });
});
