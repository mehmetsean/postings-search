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

  it("gives the words a plain character loop gives, for any Unicode text", () => {
    const wordChar = /[\p{L}\p{N}_]/u;
    function reference(text: string): string[] {
      const chars = [...text];
      const words: string[] = [];
      let current = "";
      chars.forEach((c, i) => {
        const joins = [".", "'", "\u2019"].includes(c) && current !== "" && wordChar.test(chars[i + 1] ?? "");
        if (wordChar.test(c) || joins) current += c;
        else {
          if (current !== "") words.push(current.toLowerCase());
          current = "";
        }
      });
      if (current !== "") words.push(current.toLowerCase());
      return words;
    }
    fc.assert(
      fc.property(fc.string({ unit: "grapheme", maxLength: 60 }), fc.string({ unit: "binary", maxLength: 60 }), (a, b) => {
        expect(tokenize(a)).toEqual(reference(a));
        expect(tokenize(`${a}.${b}'`)).toEqual(reference(`${a}.${b}'`));
      }),
      { numRuns: 300 },
    );
  });
});
