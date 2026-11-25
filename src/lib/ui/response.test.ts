import { describe, expect, it } from "vitest";
import { errorMessage, parseSearchResponse } from "./response";

const hit = {
  id: "fx-0001-ops-analyst",
  title: "Operations Analyst",
  company: "Example Logistics Co",
  location: "Columbus, OH",
  remote: "hybrid",
  seniority: "mid",
  salaryMin: 68000,
  salaryMax: 84000,
  currency: "USD",
  skills: ["sql"],
  postedDate: "2026-10-02",
  highlights: { title: [[{ text: "Operations", mark: true }, { text: " Analyst", mark: false }]], description: [] },
};

const body = {
  total: 1,
  page: 1,
  pageSize: 10,
  tookMs: 3,
  cached: false,
  hits: [hit],
  facets: { remote: [{ value: "hybrid", count: 1 }], seniority: [], skills: [] },
};

describe("parseSearchResponse", () => {
  it("accepts a good body", () => {
    const parsed = parseSearchResponse(body);
    expect(parsed?.total).toBe(1);
    expect(parsed?.hits[0]?.title).toBe("Operations Analyst");
  });

  it("accepts null salaries", () => {
    const parsed = parseSearchResponse({ ...body, hits: [{ ...hit, salaryMin: null, salaryMax: null }] });
    expect(parsed?.hits[0]?.salaryMin).toBeNull();
  });

  it.each([null, "text", 5, {}, { ...body, hits: "x" }, { ...body, total: "1" }, { ...body, facets: null }])(
    "rejects a wrong shape %#",
    (value) => {
      expect(parseSearchResponse(value)).toBeNull();
    },
  );

  it("rejects a hit with a wrong field type", () => {
    expect(parseSearchResponse({ ...body, hits: [{ ...hit, skills: "sql" }] })).toBeNull();
  });
});

describe("errorMessage", () => {
  it("says too many searches for 429", () => {
    expect(errorMessage(429)).toBe("Too many searches, wait a moment");
  });

  it("says search is unavailable for 503", () => {
    expect(errorMessage(503)).toBe("Search is unavailable");
  });

  it.each([400, 500, 502, 0])("gives a generic message for %i", (status) => {
    expect(errorMessage(status)).toBe("Something went wrong with the search");
  });
});
