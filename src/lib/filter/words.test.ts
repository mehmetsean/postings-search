import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { countWords, tokenRanges, tokenize } from "./words";

describe("tokenize", () => {
  it("lowercases and splits on spaces and punctuation", () => {
    expect(tokenize("Columbus, OH")).toEqual(["columbus", "oh"]);
    expect(tokenize("Power BI / DAX")).toEqual(["power", "bi", "dax"]);
  });

  it("keeps dots and apostrophes inside a word", () => {
    expect(tokenize("Node.js don't U.S. 3.5")).toEqual(["node.js", "don't", "u.s", "3.5"]);
  });

  it("gives nothing for text with no letters or digits", () => {
    expect(tokenize("  ,, !! ")).toEqual([]);
    expect(tokenize("")).toEqual([]);
  });

  it("keeps non-ASCII letters", () => {
    expect(tokenize("Zürich Köln")).toEqual(["zürich", "köln"]);
  });

  it("gives offsets that cut the same word out of the text", () => {
    const text = "Senior BI engineer, remote";
    const found = tokenRanges(text);
    expect(found.map((t) => t.word)).toEqual(["senior", "bi", "engineer", "remote"]);
    expect(found.map((t) => text.slice(t.start, t.end).toLowerCase())).toEqual(found.map((t) => t.word));
  });

  it("counts repeated words", () => {
    expect([...countWords("sql SQL excel")]).toEqual([["sql", 2], ["excel", 1]]);
  });

  it("never gives an empty word and offsets stay inside the text, for any text", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 80 }), (text) => {
        for (const token of tokenRanges(text)) {
          expect(token.word).not.toBe("");
          expect(token.start).toBeGreaterThanOrEqual(0);
          expect(token.end).toBeLessThanOrEqual(text.length);
          expect(token.end).toBeGreaterThan(token.start);
        }
      }),
    );
  });
});
