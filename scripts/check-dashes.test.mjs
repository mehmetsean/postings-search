import { describe, expect, it } from "vitest";
import { findDashes } from "./check-dashes.mjs";

const en = String.fromCharCode(0x2013);
const em = String.fromCharCode(0x2014);

describe("findDashes", () => {
  it("accepts plain text and hyphens", () => {
    expect(findDashes("a - b\nc-d")).toEqual([]);
  });

  it("reports line numbers for en and em dashes", () => {
    expect(findDashes(`ok\na ${en} b\nok\nc ${em} d`)).toEqual([2, 4]);
  });
});
