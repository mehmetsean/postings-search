import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { descriptionFragments, titleFragments } from "./highlight";

function joined(fragment: { text: string }[]): string {
  return fragment.map((s) => s.text).join("");
}

describe("titleFragments", () => {
  it("marks each matching word in the whole title", () => {
    expect(titleFragments("Senior BI Engineer", ["bi", "engineer"])).toEqual([
      [
        { text: "Senior ", mark: false },
        { text: "BI", mark: true },
        { text: " ", mark: false },
        { text: "Engineer", mark: true },
      ],
    ]);
  });

  it("gives no fragment when no word matches or there are no words", () => {
    expect(titleFragments("Data Analyst", ["dbt"])).toEqual([]);
    expect(titleFragments("Data Analyst", [])).toEqual([]);
  });

  it("keeps markup characters as plain text", () => {
    const out = titleFragments("<b>Data</b> Analyst", ["data"]);
    expect(out[0]).toEqual([
      { text: "<b>", mark: false },
      { text: "Data", mark: true },
      { text: "</b> Analyst", mark: false },
    ]);
  });
});

describe("descriptionFragments", () => {
  it("gives a short description whole, with the match marked", () => {
    expect(descriptionFragments("Check data quality", ["data"])).toEqual([
      [
        { text: "Check ", mark: false },
        { text: "data", mark: true },
        { text: " quality", mark: false },
      ],
    ]);
  });

  it("gives nothing when no word matches", () => {
    expect(descriptionFragments("Check quality", ["data"])).toEqual([]);
    expect(descriptionFragments("Check quality", [])).toEqual([]);
  });

  it("cuts a window around the first match and a second window for a far match", () => {
    const filler = "word ".repeat(60);
    const text = `${filler}alpha ${filler}${filler}beta ${filler}`;
    const out = descriptionFragments(text, ["alpha", "beta"]);
    expect(out).toHaveLength(2);
    expect(out[0]?.find((s) => s.mark)?.text).toBe("alpha");
    expect(out[1]?.find((s) => s.mark)?.text).toBe("beta");
    for (const fragment of out) expect(joined(fragment).length).toBeLessThan(170);
  });

  it("never gives more than two fragments", () => {
    const text = Array.from({ length: 10 }, () => `x ${"word ".repeat(60)}`).join("");
    expect(descriptionFragments(text, ["x"])).toHaveLength(2);
  });

  it("only returns text that is in the description, for any text and words", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 300 }), fc.array(fc.string({ minLength: 1, maxLength: 5 }), { maxLength: 3 }), (text, words) => {
        for (const fragment of descriptionFragments(text, words.map((w) => w.toLowerCase()))) {
          expect(text.includes(joined(fragment))).toBe(true);
          expect(fragment.every((s) => s.text !== "")).toBe(true);
        }
      }),
    );
  });
});
