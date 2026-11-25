import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { toSegments } from "./highlight";

describe("toSegments", () => {
  it("splits marked and plain text", () => {
    expect(toSegments("Build <mark>power</mark> <mark>bi</mark> reports")).toEqual([
      { text: "Build ", mark: false },
      { text: "power", mark: true },
      { text: " ", mark: false },
      { text: "bi", mark: true },
      { text: " reports", mark: false },
    ]);
  });

  it("returns one plain segment when nothing is marked", () => {
    expect(toSegments("Plain text")).toEqual([{ text: "Plain text", mark: false }]);
  });

  it("returns no segments for an empty fragment", () => {
    expect(toSegments("")).toEqual([]);
  });

  it("keeps a script tag from a description as text", () => {
    const fragment = "Run &lt;script&gt;alert(1)&lt;&#x2F;script&gt; and <mark>sql</mark>";
    const segments = toSegments(fragment);
    expect(segments).toEqual([
      { text: "Run <script>alert(1)</script> and ", mark: false },
      { text: "sql", mark: true },
    ]);
  });

  it("decodes quotes, ampersands and apostrophes inside a mark", () => {
    expect(toSegments("<mark>R&amp;D &quot;lab&quot; it&#x27;s</mark>")).toEqual([
      { text: 'R&D "lab" it\'s', mark: true },
    ]);
  });

  it("keeps an escaped mark tag from the description as text", () => {
    expect(toSegments("&lt;mark&gt;x&lt;&#x2F;mark&gt;")).toEqual([{ text: "<mark>x</mark>", mark: false }]);
  });

  it("does not decode twice", () => {
    expect(toSegments("&amp;lt;")).toEqual([{ text: "&lt;", mark: false }]);
  });

  it("keeps an unknown entity as it is", () => {
    expect(toSegments("a &copy; b")).toEqual([{ text: "a &copy; b", mark: false }]);
  });

  it("joins back to the original text for any text with no tags", () => {
    fc.assert(
      fc.property(fc.string().filter((s) => !s.includes("<mark>") && !s.includes("</mark>") && !s.includes("&")), (text) => {
        const joined = toSegments(text).map((s) => s.text).join("");
        expect(joined).toBe(text);
      }),
    );
  });
});
