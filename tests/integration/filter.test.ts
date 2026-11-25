import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadFixture } from "../../src/lib/fixture";
import { prepare, type Doc } from "../../src/lib/filter/filter";
import { searchDocs } from "../../src/lib/filter/respond";
import { tokenize } from "../../src/lib/filter/words";
import { generatePostings } from "../../src/lib/generate/generate";
import { remotePolicies, seniorities } from "../../src/lib/posting";
import { parseParams } from "../../src/lib/search/params";
import type { SearchResponse } from "../../src/lib/search/mapper";
import type { Deps } from "../../src/lib/search/handler";
import type { Services } from "../../src/lib/search/services";
import { enabled, fixedNow, get, loadFixtureInto, openServices, withClock } from "./setup";

const index = "postings-test-filter";
const extra = generatePostings(300, 21);
let services: Services;
let deps: Deps;
let docs: Doc[];

function local(query: string): SearchResponse {
  const parsed = parseParams(new URLSearchParams(query));
  if (!parsed.ok) throw new Error(parsed.message);
  return searchDocs(docs, parsed.params, new Date(fixedNow));
}

async function remote(query: string): Promise<SearchResponse> {
  return (await get(deps, query)).json() as Promise<SearchResponse>;
}

function idList(body: SearchResponse): string[] {
  return body.hits.map((hit) => String(hit.id));
}

const queryArb = fc
  .record({
    remote: fc.option(fc.constantFrom(...remotePolicies), { nil: undefined, freq: 2 }),
    seniority: fc.option(fc.constantFrom(...seniorities), { nil: undefined, freq: 2 }),
    location: fc.option(fc.constantFrom("columbus", "tx", "Remote US", "me portland", "de", "uk", "boston ma", "zzz"), { nil: undefined, freq: 2 }),
    skills: fc.uniqueArray(fc.constantFrom("sql", "python", "excel", "dbt", "Power BI", "reporting", "wms"), { maxLength: 2 }),
    salaryMin: fc.option(fc.integer({ min: 0, max: 200 }).map((k) => k * 1000), { nil: undefined, freq: 2 }),
    salaryMax: fc.option(fc.integer({ min: 0, max: 250 }).map((k) => k * 1000), { nil: undefined, freq: 2 }),
    postedWithin: fc.option(fc.integer({ min: 1, max: 365 }), { nil: undefined, freq: 2 }),
    sort: fc.constantFrom("relevance", "date"),
    page: fc.integer({ min: 1, max: 3 }),
  })
  .filter((r) => r.salaryMin === undefined || r.salaryMax === undefined || r.salaryMax >= r.salaryMin)
  .map((r) => {
    const query = new URLSearchParams({ sort: r.sort, page: String(r.page), pageSize: "20" });
    for (const key of ["remote", "seniority", "location", "salaryMin", "salaryMax", "postedWithin"] as const) {
      const value = r[key];
      if (value !== undefined) query.set(key, String(value));
    }
    if (r.skills.length > 0) query.set("skills", r.skills.join(","));
    return query.toString();
  });

describe.skipIf(!enabled)("static filter against Elasticsearch", () => {
  beforeAll(async () => {
    services = openServices(index);
    await loadFixtureInto(services, index, extra);
    deps = withClock(services, "10.0.0.2");
    docs = prepare([...loadFixture(), ...extra]);
  });

  afterAll(async () => {
    await services.es.indices.delete({ index, ignore_unavailable: true });
    await services.close();
  });

  it("holds the fixture and the generated postings in both", async () => {
    const want = loadFixture().length + extra.length;
    expect(want).toBeGreaterThan(300);
    expect(docs).toHaveLength(want);
    expect((await remote("pageSize=1")).total).toBe(want);
  });

  it("gives the same hits, order, total and facets for filter-only queries", async () => {
    let nonEmpty = 0;
    await fc.assert(
      fc.asyncProperty(queryArb, async (query) => {
        await services.redis.flushdb();
        const want = await remote(query);
        const got = local(query);
        if (want.total > 0) nonEmpty += 1;
        expect(got.total).toBe(want.total);
        expect(idList(got)).toEqual(idList(want));
        expect(got.facets).toEqual(want.facets);
      }),
      { numRuns: 60, seed: process.env.FC_SEED === undefined ? undefined : Number(process.env.FC_SEED) },
    );
    expect(nonEmpty).toBeGreaterThan(15);
  });

  it("gives the same hit sets for words in q", async () => {
    const words = ["dbt", "data", "power bi", "engineer", "senior analyst", "sql excel", "reporting", "you track", "forecast", "nothingmatches", "Analyst"];
    for (const word of words) {
      const query = `q=${encodeURIComponent(word)}&pageSize=50&sort=date`;
      await services.redis.flushdb();
      const want = await remote(query);
      const got = local(query);
      expect(got.total, word).toBe(want.total);
      expect(new Set(idList(got)), word).toEqual(new Set(idList(want)));
    }
  });

  it("splits text into the same words as the standard analyzer for common text", async () => {
    const samples = ["Columbus, OH", "Power BI / DAX", "Senior Data Engineer", "node.js 3.5 don't", "U.S. remote", "Zürich Köln", "data_modeling v2", "a-b c+d"];
    for (const text of samples) {
      const result = await services.es.indices.analyze({ analyzer: "standard", text });
      expect(tokenize(text), text).toEqual(result.tokens?.map((t) => t.token));
    }
  });
});
