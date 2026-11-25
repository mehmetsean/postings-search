import { describe, expect, it } from "vitest";
import { mapHit, toResponse, type EsResponse } from "./mapper";
import type { SearchParams } from "./params";

const params: SearchParams = { q: "", skills: [], page: 2, pageSize: 5, sort: "relevance" };

const source = {
  id: "fx-0001-ops-analyst",
  title: "Operations Analyst",
  company: "Example Logistics Co",
  location: "Columbus, OH",
  remote_policy: "hybrid",
  seniority: "mid",
  salary_min: 68000,
  salary_max: 84000,
  currency: "USD",
  skills: ["sql", "excel"],
  posted_date: "2026-10-02",
};

describe("mapHit", () => {
  it("turns snake_case into camelCase and remote_policy into remote", () => {
    expect(mapHit({ _source: source })).toEqual({
      id: "fx-0001-ops-analyst",
      title: "Operations Analyst",
      company: "Example Logistics Co",
      location: "Columbus, OH",
      remote: "hybrid",
      seniority: "mid",
      salaryMin: 68000,
      salaryMax: 84000,
      currency: "USD",
      skills: ["sql", "excel"],
      postedDate: "2026-10-02",
      highlights: { title: [], description: [] },
    });
  });

  it("shows missing salary as null", () => {
    const hit = mapHit({ _source: { ...source, salary_min: null, salary_max: undefined } });
    expect(hit.salaryMin).toBeNull();
    expect(hit.salaryMax).toBeNull();
  });

  it("turns highlight strings into segments", () => {
    const hit = mapHit({ _source: source, highlight: { title: ["<mark>Operations</mark> Analyst"] } });
    expect(hit.highlights).toEqual({
      title: [[{ text: "Operations", mark: true }, { text: " Analyst", mark: false }]],
      description: [],
    });
  });
});

describe("toResponse", () => {
  const es: EsResponse = {
    hits: { total: { value: 11 }, hits: [{ _source: source }] },
    aggregations: {
      remote: { values: { buckets: [{ key: "hybrid", doc_count: 7 }, { key: "remote", doc_count: 4 }] } },
      seniority: { values: { buckets: [{ key: "mid", doc_count: 11 }] } },
    },
  };

  it("maps total, paging, hits and facets", () => {
    const result = toResponse(es, params, 12);
    expect(result.total).toBe(11);
    expect([result.page, result.pageSize, result.tookMs, result.cached]).toEqual([2, 5, 12, false]);
    expect(result.hits).toHaveLength(1);
    expect(result.facets.remote).toEqual([
      { value: "hybrid", count: 7 },
      { value: "remote", count: 4 },
    ]);
    expect(result.facets.seniority).toEqual([{ value: "mid", count: 11 }]);
  });

  it("gives an empty list for a facet without a values key", () => {
    const odd = { hits: es.hits, aggregations: { remote: {} } } as unknown as EsResponse;
    expect(toResponse(odd, params, 0).facets.remote).toEqual([]);
  });

  it("gives an empty list for a facet that is missing", () => {
    expect(toResponse(es, params, 0).facets.skills).toEqual([]);
    expect(toResponse({ hits: es.hits }, params, 0).facets.remote).toEqual([]);
  });
});
