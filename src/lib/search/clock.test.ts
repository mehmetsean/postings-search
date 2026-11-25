import { describe, expect, it } from "vitest";
import { fixedNowFrom } from "./clock";

describe("fixedNowFrom", () => {
  it("is undefined when unset or empty", () => {
    expect(fixedNowFrom(undefined)).toBeUndefined();
    expect(fixedNowFrom("")).toBeUndefined();
  });

  it("reads a date", () => {
    expect(fixedNowFrom("2026-11-24T00:00:00Z")).toBe(Date.UTC(2026, 10, 24));
  });

  it("throws on text that is not a date", () => {
    expect(() => fixedNowFrom("tomorrow")).toThrow("SEARCH_NOW must be a date such as 2026-11-24T00:00:00Z");
  });
});
