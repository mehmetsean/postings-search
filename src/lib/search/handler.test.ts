import { afterEach, describe, expect, it, vi } from "vitest";
import { remoteAddress } from "./address";
import { handleSearch, isUnavailable, type Deps } from "./handler";
import type { EsResponse } from "./mapper";

const fixedNow = Date.parse("2026-11-16T12:00:00Z");

const esAnswer: EsResponse = {
  hits: {
    total: { value: 1 },
    hits: [
      {
        _source: {
          id: "fx-0003-bi-intern",
          title: "BI Intern",
          company: "Demo Retail Inc",
          location: "Denver, CO",
          remote_policy: "onsite",
          seniority: "intern",
          salary_min: 42000,
          salary_max: 48000,
          currency: "USD",
          skills: ["excel", "sql"],
          posted_date: "2026-10-07",
        },
      },
    ],
  },
  aggregations: { remote: { values: { buckets: [{ key: "onsite", doc_count: 1 }] } } },
};

type Fake = Deps & {
  bodies: Record<string, unknown>[];
  stored: Map<string, { value: string; ttl: number }>;
};

function fake(patch: Partial<Deps> = {}): Fake {
  const bodies: Record<string, unknown>[] = [];
  const stored = new Map<string, { value: string; ttl: number }>();
  const counts = new Map<string, number>();
  const deps: Fake = {
    bodies,
    stored,
    index: "postings",
    now: () => fixedNow,
    remoteAddress: () => "10.0.0.1",
    async search(body) {
      bodies.push(body);
      return esAnswer;
    },
    async cacheGet(key) {
      return stored.get(key)?.value ?? null;
    },
    async cacheSet(key, value, ttl) {
      stored.set(key, { value, ttl });
    },
    counter: {
      async incr(key) {
        counts.set(key, (counts.get(key) ?? 0) + 1);
        return counts.get(key) ?? 0;
      },
    },
    ...patch,
  };
  return deps;
}

function get(query: string): Request {
  return new Request(`http://localhost/api/search?${query}`);
}

afterEach(() => vi.restoreAllMocks());

describe("handleSearch success", () => {
  it("answers 200 with the mapped response", async () => {
    const response = await handleSearch(get("q=intern"), fake());
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.total).toBe(1);
    expect(body.cached).toBe(false);
    expect(body.hits[0].id).toBe("fx-0003-bi-intern");
    expect(body.hits[0].remote).toBe("onsite");
    expect(body.facets.remote).toEqual([{ value: "onsite", count: 1 }]);
  });

  it("uses the injected clock for the date cutoff", async () => {
    const deps = fake();
    await handleSearch(get("postedWithin=7"), deps);
    expect(JSON.stringify(deps.bodies[0])).toContain('"gte":"2026-11-09"');
  });

  it("uses queryNow for the date cutoff when it is set", async () => {
    const deps = fake({ queryNow: () => Date.parse("2026-11-24T00:00:00Z") });
    await handleSearch(get("postedWithin=7"), deps);
    expect(JSON.stringify(deps.bodies[0])).toContain('"gte":"2026-11-17"');
  });

  it("stores a miss for 30 seconds and serves the repeat from the cache", async () => {
    const deps = fake();
    await handleSearch(get("q=intern&remote=onsite"), deps);
    expect(deps.stored.size).toBe(1);
    expect([...deps.stored.values()][0]?.ttl).toBe(30);
    const again = await (await handleSearch(get("remote=onsite&q=intern"), deps)).json();
    expect(again.cached).toBe(true);
    expect(again.total).toBe(1);
    expect(deps.bodies).toHaveLength(1);
  });

  it("measures tookMs with the clock", async () => {
    let t = fixedNow;
    const deps = fake({ now: () => (t += 5) });
    const body = await (await handleSearch(get(""), deps)).json();
    expect(body.tookMs).toBe(5);
  });

  it("skips a cache that throws on read and on write", async () => {
    const deps = fake({
      async cacheGet() {
        throw new Error("down");
      },
      async cacheSet() {
        throw new Error("down");
      },
    });
    const response = await handleSearch(get("q=a"), deps);
    expect(response.status).toBe(200);
    expect((await response.json()).cached).toBe(false);
  });

  it("treats valid JSON of the wrong shape as a miss", async () => {
    for (const raw of ["{}", "null", "[]", "5", '{"total":"1","hits":[],"facets":{}}', '{"total":1,"hits":{},"facets":{}}', '{"total":1,"hits":[]}', '{"total":1,"hits":[],"facets":null}']) {
      const deps = fake({
        async cacheGet() {
          return raw;
        },
      });
      const response = await handleSearch(get("q=a"), deps);
      expect(response.status).toBe(200);
      expect((await response.json()).cached).toBe(false);
      expect(deps.bodies).toHaveLength(1);
    }
  });

  it("treats a broken cache value as a miss", async () => {
    const deps = fake({
      async cacheGet() {
        return "{not json";
      },
    });
    const response = await handleSearch(get("q=a"), deps);
    expect(response.status).toBe(200);
    expect(deps.bodies).toHaveLength(1);
  });
});

describe("handleSearch errors", () => {
  it("answers 400 with the field", async () => {
    const response = await handleSearch(get("page=0"), fake());
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "invalid_param", message: "page must be a whole number from 1 to 100", field: "page" },
    });
  });

  it("answers 429 with Retry-After on the 61st request", async () => {
    const deps = fake();
    for (let i = 0; i < 60; i += 1) expect((await handleSearch(get(""), deps)).status).toBe(200);
    const response = await handleSearch(get(""), deps);
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect((await response.json()).error.code).toBe("rate_limited");
  });

  it("limits each remote address on its own", async () => {
    let address = "a";
    const deps = fake({ remoteAddress: () => address });
    for (let i = 0; i < 61; i += 1) await handleSearch(get(""), deps);
    address = "b";
    expect((await handleSearch(get(""), deps)).status).toBe(200);
  });

  it("limits before it checks the parameters", async () => {
    const deps = fake();
    for (let i = 0; i < 60; i += 1) await handleSearch(get(""), deps);
    expect((await handleSearch(get("page=0"), deps)).status).toBe(429);
  });

  it("answers 503 when Elasticsearch cannot be reached", async () => {
    const error = Object.assign(new Error("refused"), { name: "ConnectionError" });
    const deps = fake({
      async search() {
        throw error;
      },
    });
    const response = await handleSearch(get(""), deps);
    expect(response.status).toBe(503);
    expect((await response.json()).error).toEqual({
      code: "search_unavailable",
      message: "Search is not available",
      field: "",
    });
  });

  it("answers 503 and skips the cache when the search timed out", async () => {
    const deps = fake({
      async search() {
        return { ...esAnswer, timed_out: true, _shards: { failed: 0 } };
      },
    });
    const response = await handleSearch(get("q=intern"), deps);
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("search_unavailable");
    expect(deps.stored.size).toBe(0);
  });

  it("answers 503 and skips the cache when a shard failed", async () => {
    const deps = fake({
      async search() {
        return { ...esAnswer, timed_out: false, _shards: { failed: 1 } };
      },
    });
    const response = await handleSearch(get("q=intern"), deps);
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("search_unavailable");
    expect(deps.stored.size).toBe(0);
  });

  it("caches a full answer with no failed shards", async () => {
    const deps = fake({
      async search() {
        return { ...esAnswer, timed_out: false, _shards: { failed: 0 } };
      },
    });
    expect((await handleSearch(get("q=intern"), deps)).status).toBe(200);
    expect(deps.stored.size).toBe(1);
  });

  it("answers 500 when the index is missing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const missing = Object.assign(new Error("index_not_found_exception"), { name: "ResponseError", statusCode: 404 });
    const deps = fake({
      async search() {
        throw missing;
      },
    });
    const response = await handleSearch(get(""), deps);
    expect(response.status).toBe(500);
    expect((await response.json()).error.code).toBe("internal");
  });

  it("shares one bucket for callers with a spoofed address header", async () => {
    const deps = fake({ remoteAddress });
    const spoofed = (i: number) =>
      new Request("http://localhost/api/search", { headers: { "x-remote-address": `not-an-ip-${i}`, "x-forwarded-for": `1.1.1.${i}` } });
    for (let i = 0; i < 60; i += 1) expect((await handleSearch(spoofed(i), deps)).status).toBe(200);
    expect((await handleSearch(spoofed(61), deps)).status).toBe(429);
  });

  it("answers 500 with no stack in the body for anything else", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const deps = fake({
      async search() {
        throw new Error("secret detail");
      },
    });
    const response = await handleSearch(get(""), deps);
    const text = await response.text();
    expect(response.status).toBe(500);
    expect(JSON.parse(text).error.code).toBe("internal");
    expect(text).not.toContain("secret detail");
    expect(text).not.toContain("at ");
  });
});

describe("isUnavailable", () => {
  it("is true for connection errors and gateway statuses", () => {
    expect(isUnavailable({ name: "ConnectionError" })).toBe(true);
    expect(isUnavailable({ name: "TimeoutError" })).toBe(true);
    expect(isUnavailable({ name: "NoLivingConnectionsError" })).toBe(true);
    for (const statusCode of [502, 503, 504]) expect(isUnavailable({ statusCode })).toBe(true);
  });

  it("is false for other errors", () => {
    expect(isUnavailable(new Error("x"))).toBe(false);
    expect(isUnavailable({ statusCode: 400 })).toBe(false);
    expect(isUnavailable(null)).toBe(false);
  });
});
