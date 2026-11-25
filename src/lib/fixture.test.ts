import { describe, expect, it } from "vitest";
import { loadFixture } from "./fixture";

describe("loadFixture", () => {
  const postings = loadFixture();

  it("has 24 postings with unique ids", () => {
    expect(postings).toHaveLength(24);
    expect(new Set(postings.map((p) => p.id)).size).toBe(24);
  });

  it("starts with the expected first title", () => {
    expect(postings[0]?.title).toBe("Operations Analyst");
  });

  it("covers null salaries and a lead posting", () => {
    expect(postings.filter((p) => p.salary_min === null)).toHaveLength(3);
    expect(postings.filter((p) => p.seniority === "lead")).toHaveLength(2);
  });

  it("uses only the synthetic source", () => {
    expect(postings.every((p) => p.source === "synthetic")).toBe(true);
  });
});
