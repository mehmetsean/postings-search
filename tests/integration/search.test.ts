import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadFixture } from "../../src/lib/fixture";
import type { Deps } from "../../src/lib/search/handler";
import type { Services } from "../../src/lib/search/services";
import { enabled, fixedNow, redisUrl, get, ids, loadFixtureInto, openServices, withClock } from "./setup";

type Body = {
  total: number;
  cached: boolean;
  hits: { id: string; highlights: { title: unknown[]; description: unknown[] } }[];
  facets: Record<"remote" | "seniority" | "skills", { value: string; count: number }[]>;
};

async function json(deps: Deps, query: string): Promise<Body> {
  return (await get(deps, query)).json() as Promise<Body>;
}

const all = Array.from({ length: 24 }, (_, i) => `fx-${String(i + 1).padStart(4, "0")}`);

describe.skipIf(!enabled)("search against Elasticsearch and Redis", () => {
  let services: Services;
  let deps: Deps;

  beforeAll(async () => {
    services = openServices("postings-test");
    await loadFixtureInto(services, "postings-test");
    deps = withClock(services, "10.0.0.1");
  });

  beforeEach(async () => {
    await services.redis.flushdb();
  });

  afterAll(async () => {
    await services.es.indices.delete({ index: "postings-test", ignore_unavailable: true });
    await services.close();
  });

  it("holds the 24 fixture postings", async () => {
    expect((await json(deps, "pageSize=1")).total).toBe(24);
    expect(loadFixture()).toHaveLength(24);
  });

  describe("q", () => {
    it("finds a skill word in two postings", async () => {
      expect((await ids(deps, "q=dbt")).sort()).toEqual(["fx-0002", "fx-0013"]);
    });

    it("finds a skill word that is not in any title", async () => {
      expect((await ids(deps, "q=forecasting")).sort()).toEqual(["fx-0004", "fx-0016"]);
    });

    it("does not stem: only the exact word form matches", async () => {
      expect((await json(deps, "q=engineers")).total).toBe(0);
      expect((await ids(deps, "q=engineer")).sort()).toEqual(["fx-0002", "fx-0006", "fx-0008", "fx-0013", "fx-0020", "fx-0021", "fx-0022"]);
    });

    it("ranks title hits before a description-only hit", async () => {
      const found = await ids(deps, "q=data&pageSize=50");
      const descriptionOnly = found.indexOf("fx-0003");
      expect(descriptionOnly).toBeGreaterThan(0);
      for (const titleHit of ["fx-0002", "fx-0010", "fx-0012", "fx-0016", "fx-0018", "fx-0020", "fx-0024"]) {
        expect(found.indexOf(titleHit)).toBeGreaterThanOrEqual(0);
        expect(found.indexOf(titleHit)).toBeLessThan(descriptionOnly);
      }
    });

    it("gives the README example result", async () => {
      const body = await json(deps, "q=dbt&remote=remote&pageSize=2");
      expect(body.total).toBe(2);
      expect(body.hits.map((h) => h.id.slice(0, 7)).sort()).toEqual(["fx-0002", "fx-0013"]);
    });

    it("finds a word in title and skills together", async () => {
      expect((await ids(deps, "q=bi&pageSize=10")).sort()).toEqual(["fx-0001", "fx-0003", "fx-0009", "fx-0012", "fx-0022"]);
    });

    it("needs every word in one field", async () => {
      expect((await ids(deps, "q=power%20bi")).sort()).toEqual(["fx-0001", "fx-0009", "fx-0012", "fx-0022"]);
    });

    it("finds a title word", async () => {
      expect((await ids(deps, "q=intern")).sort()).toEqual(["fx-0003", "fx-0018"]);
    });

    it("combines q with a filter", async () => {
      const found = await ids(deps, "q=sql&remote=remote");
      expect(found.sort()).toEqual(["fx-0002", "fx-0006", "fx-0010", "fx-0013", "fx-0020", "fx-0022"]);
    });
  });

  describe("filters", () => {
    it("remote", async () => {
      expect((await json(deps, "remote=remote")).total).toBe(8);
      expect((await json(deps, "remote=hybrid")).total).toBe(9);
      expect((await json(deps, "remote=onsite")).total).toBe(7);
    });

    it("seniority including lead", async () => {
      expect((await json(deps, "seniority=mid")).total).toBe(8);
      expect((await json(deps, "seniority=junior")).total).toBe(4);
      expect((await ids(deps, "seniority=lead")).sort()).toEqual(["fx-0005", "fx-0015"]);
    });

    it("location needs every word and ignores case", async () => {
      expect((await ids(deps, "location=columbus")).sort()).toEqual(["fx-0001", "fx-0009"]);
      expect((await ids(deps, "location=Portland%20ME")).sort()).toEqual(["fx-0007", "fx-0021"]);
      expect((await ids(deps, "location=DE")).sort()).toEqual(["fx-0013", "fx-0018", "fx-0024"]);
    });

    it("skills need all listed values", async () => {
      expect((await ids(deps, "skills=dbt")).sort()).toEqual(["fx-0002", "fx-0013"]);
      expect((await ids(deps, "skills=dax,sql")).sort()).toEqual(["fx-0009", "fx-0022"]);
      expect(await ids(deps, "skills=python,forecasting")).toEqual(["fx-0016"]);
      expect((await json(deps, "skills=forecasting,dbt")).total).toBe(0);
    });

    it("postedWithin uses the clock of 2026-11-16", async () => {
      expect((await ids(deps, "postedWithin=7")).sort()).toEqual(["fx-0021", "fx-0022", "fx-0023", "fx-0024"]);
      expect((await json(deps, "postedWithin=8")).total).toBe(5);
      expect((await json(deps, "postedWithin=365")).total).toBe(24);
    });
  });

  describe("salary overlap", () => {
    it("matches at the exact top edge and not one dollar above", async () => {
      expect(await ids(deps, "salaryMin=230000")).toEqual(["fx-0008"]);
      expect((await json(deps, "salaryMin=230001")).total).toBe(0);
    });

    it("matches at the exact bottom edge and not one dollar below", async () => {
      expect(await ids(deps, "salaryMax=42000")).toEqual(["fx-0003"]);
      expect((await json(deps, "salaryMax=41999")).total).toBe(0);
    });

    it("includes a range that touches the request on both sides", async () => {
      expect((await ids(deps, "salaryMin=48000&salaryMax=52000")).sort()).toEqual(["fx-0003", "fx-0004"]);
    });

    it("includes an equal edge for a lower bound only", async () => {
      expect((await ids(deps, "salaryMin=150000")).sort()).toEqual(["fx-0002", "fx-0005", "fx-0006", "fx-0008", "fx-0022"]);
      expect((await ids(deps, "salaryMin=150001")).sort()).toEqual(["fx-0002", "fx-0005", "fx-0006", "fx-0008"]);
    });

    it("leaves out null salaries and other currencies", async () => {
      const found = await ids(deps, "salaryMin=0&pageSize=50");
      expect(found).toHaveLength(17);
      for (const out of ["fx-0010", "fx-0015", "fx-0018", "fx-0012", "fx-0013", "fx-0020", "fx-0024"]) {
        expect(found).not.toContain(out);
      }
    });

    it("keeps GBP and EUR postings out even when their range overlaps", async () => {
      expect((await ids(deps, "salaryMin=52000&salaryMax=64000")).sort()).toEqual(["fx-0004", "fx-0007", "fx-0014"]);
    });
  });

  describe("paging and sort", () => {
    it("pages through all 24 with no gap and no repeat", async () => {
      const seen: string[] = [];
      for (let page = 1; page <= 5; page += 1) {
        const body = await json(deps, `pageSize=5&page=${page}`);
        expect(body.total).toBe(24);
        seen.push(...body.hits.map((h) => h.id.slice(0, 7)));
      }
      expect(seen).toEqual(all);
      expect((await json(deps, "pageSize=5&page=6")).hits).toEqual([]);
    });

    it("sorts by date, newest first, with the id tiebreak", async () => {
      expect(await ids(deps, "sort=date&pageSize=5")).toEqual(["fx-0024", "fx-0023", "fx-0022", "fx-0021", "fx-0020"]);
      expect(await ids(deps, "sort=date&pageSize=5&page=2")).toEqual(["fx-0019", "fx-0018", "fx-0017", "fx-0016", "fx-0015"]);
    });

    it("reaches the last allowed window", async () => {
      const body = await json(deps, "page=20&pageSize=50");
      expect(body.total).toBe(24);
      expect(body.hits).toEqual([]);
    });
  });

  describe("facets", () => {
    it("counts remote and seniority over all postings", async () => {
      const body = await json(deps, "pageSize=1");
      expect(body.facets.remote).toEqual([
        { value: "hybrid", count: 9 },
        { value: "remote", count: 8 },
        { value: "onsite", count: 7 },
      ]);
      expect(body.facets.seniority).toEqual([
        { value: "mid", count: 8 },
        { value: "senior", count: 6 },
        { value: "junior", count: 4 },
        { value: "intern", count: 2 },
        { value: "lead", count: 2 },
        { value: "staff", count: 2 },
      ]);
    });

    it("counts a skill", async () => {
      const body = await json(deps, "pageSize=1");
      expect(body.facets.skills.find((f) => f.value === "sql")).toEqual({ value: "sql", count: 16 });
    });

    it("adds up to the total for a single valued field, under a filter", async () => {
      const body = await json(deps, "seniority=mid");
      const sum = body.facets.remote.reduce((n, f) => n + f.count, 0);
      expect(body.total).toBe(8);
      expect(sum).toBe(8);
      expect(body.facets.remote).toEqual([
        { value: "hybrid", count: 4 },
        { value: "remote", count: 3 },
        { value: "onsite", count: 1 },
      ]);
    });
  });

  describe("facets with a filter set", () => {
    it("keeps the other remote values for the q match", async () => {
      const body = await json(deps, "q=sql&remote=remote");
      expect(body.total).toBe(6);
      expect(body.facets.remote).toEqual([
        { value: "hybrid", count: 7 },
        { value: "remote", count: 6 },
        { value: "onsite", count: 3 },
      ]);
      expect(body.facets.seniority).toEqual([
        { value: "senior", count: 3 },
        { value: "mid", count: 2 },
        { value: "staff", count: 1 },
      ]);
    });

    it("keeps the other seniority values for the q match", async () => {
      const body = await json(deps, "q=sql&seniority=senior");
      expect(body.total).toBe(4);
      expect(body.facets.seniority).toEqual([
        { value: "mid", count: 7 },
        { value: "senior", count: 4 },
        { value: "intern", count: 2 },
        { value: "junior", count: 1 },
        { value: "lead", count: 1 },
        { value: "staff", count: 1 },
      ]);
    });

    it("keeps the posted date filter on every facet and drops only the remote filter", async () => {
      const body = await json(deps, "postedWithin=30&remote=remote");
      expect(body.total).toBe(5);
      expect(body.facets.remote).toEqual([
        { value: "hybrid", count: 6 },
        { value: "onsite", count: 5 },
        { value: "remote", count: 5 },
      ]);
      expect(body.facets.seniority).toEqual([
        { value: "mid", count: 3 },
        { value: "senior", count: 1 },
        { value: "staff", count: 1 },
      ]);
    });

    it("keeps a salary filter on every facet", async () => {
      const body = await json(deps, "salaryMin=150000");
      expect(body.total).toBe(5);
      expect(body.facets.remote).toEqual([
        { value: "remote", count: 4 },
        { value: "hybrid", count: 1 },
      ]);
      expect(body.facets.seniority).toEqual([
        { value: "senior", count: 3 },
        { value: "lead", count: 1 },
        { value: "staff", count: 1 },
      ]);
    });

    it("narrows the skills facet with a chosen skill", async () => {
      const body = await json(deps, "q=sql&skills=python");
      expect(body.total).toBe(8);
      const counts = Object.fromEntries(body.facets.skills.map((f) => [f.value, f.count]));
      expect(counts.python).toBe(8);
      expect(counts.sql).toBe(8);
      expect(counts.dbt).toBe(2);
      expect(counts.excel).toBe(1);
      expect(counts["power bi"]).toBeUndefined();
      expect(body.facets.remote).toEqual([
        { value: "remote", count: 5 },
        { value: "hybrid", count: 2 },
        { value: "onsite", count: 1 },
      ]);
    });

    it("still counts skills under every filter", async () => {
      const body = await json(deps, "remote=remote&seniority=senior");
      expect(body.total).toBe(3);
      expect(body.facets.skills.find((f) => f.value === "python")).toEqual({ value: "python", count: 2 });
    });
  });

  describe("highlight", () => {
    it("marks a word in the description", async () => {
      const body = await json(deps, "q=dbt");
      const hit = body.hits.find((h) => h.id.startsWith("fx-0013"));
      expect(hit?.highlights.description).toEqual([
        [
          { text: "Maintain tested ", mark: false },
          { text: "dbt", mark: true },
          { text: " models for the sales and stock marts.", mark: false },
        ],
      ]);
      expect(body.hits.find((h) => h.id.startsWith("fx-0002"))?.highlights.description).toEqual([]);
    });

    it("marks a word in the title", async () => {
      const body = await json(deps, "q=intern");
      const hit = body.hits.find((h) => h.id.startsWith("fx-0003"));
      expect(hit?.highlights.title).toEqual([
        [
          { text: "BI ", mark: false },
          { text: "Intern", mark: true },
        ],
      ]);
    });
  });

  describe("cache and rate limit", () => {
    it("serves the second identical call from the cache", async () => {
      const first = await json(deps, "q=dbt&skills=sql");
      const second = await json(deps, "skills=sql&q=dbt");
      expect(first.cached).toBe(false);
      expect(second.cached).toBe(true);
      expect(second.hits.map((h) => h.id)).toEqual(first.hits.map((h) => h.id));
      expect(first.total).toBe(2);
      const keys = await services.redis.keys("search:*");
      expect(keys).toHaveLength(1);
      const ttl = await services.redis.ttl(keys[0] ?? "");
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(30);
    });

    it("answers 429 on the 61st request", async () => {
      const mine = withClock(services, "10.9.9.9");
      for (let i = 1; i <= 60; i += 1) expect((await get(mine, "pageSize=1")).status).toBe(200);
      const limited = await get(mine, "pageSize=1");
      expect(limited.status).toBe(429);
      expect(limited.headers.get("retry-after")).toBe(String(60 - (Math.floor(fixedNow / 1000) % 60)));
      expect((await get(withClock(services, "10.9.9.8"), "pageSize=1")).status).toBe(200);
    });
  });

  describe("outages", () => {
    it("answers normally when Redis is down", async () => {
      const broken = openServices("postings-test", "redis://127.0.0.1:6390/1");
      try {
        const down = withClock(broken, "10.0.0.2");
        const started = Date.now();
        const first = await get(down, "q=dbt");
        const second = await json(down, "q=dbt");
        expect(first.status).toBe(200);
        expect(second.total).toBe(2);
        expect(second.cached).toBe(false);
        expect(Date.now() - started).toBeLessThan(10000);
      } finally {
        await broken.close();
      }
    });

    it("adds under 200 ms per request after the first when Redis is down", async () => {
      const broken = openServices("postings-test", "redis://127.0.0.1:6390/1");
      try {
        const down = withClock(broken, "10.0.0.5");
        expect((await get(down, "q=dbt")).status).toBe(200);
        const fast = withClock(services, "10.0.0.6");
        await get(fast, "q=sql");
        let base = Infinity;
        let slow = Infinity;
        for (let i = 0; i < 3; i += 1) {
          await services.redis.flushdb();
          let t = performance.now();
          await get(fast, "q=sql");
          base = Math.min(base, performance.now() - t);
          t = performance.now();
          const response = await get(down, "q=sql");
          slow = Math.min(slow, performance.now() - t);
          expect(response.status).toBe(200);
        }
        expect(slow - base).toBeLessThan(200);
      } finally {
        await broken.close();
      }
    });

    it("answers 500 when the index does not exist", async () => {
      const missing = openServices("postings-test-no-such-index");
      try {
        const response = await get(withClock(missing, "10.0.0.4"), "q=dbt");
        expect(response.status).toBe(500);
        expect(((await response.json()) as { error: { code: string } }).error.code).toBe("internal");
      } finally {
        await missing.close();
      }
    });

    it("answers 503 when Elasticsearch is down", async () => {
      const broken = openServices("postings-test", redisUrl, "http://127.0.0.1:9201");
      try {
        const response = await get(withClock(broken, "10.0.0.3"), "q=dbt");
        expect(response.status).toBe(503);
        expect(((await response.json()) as { error: { code: string } }).error.code).toBe("search_unavailable");
      } finally {
        await broken.close();
      }
    });
  });
});
