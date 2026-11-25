import { describe, expect, it } from "vitest";
import { loadFixture } from "../fixture";
import { createStaticFetch, latestDate } from "./static";

const postings = loadFixture();

async function ask(fetchFn: ReturnType<typeof createStaticFetch>, query: string): Promise<Response> {
  return fetchFn(`/api/search?${query}`);
}

describe("latestDate", () => {
  it("gives the newest posted date as UTC midnight", () => {
    expect(latestDate(postings).toISOString()).toBe("2026-11-16T00:00:00.000Z");
  });
});

describe("createStaticFetch", () => {
  it("answers like the search route, with the clock at the newest posting", async () => {
    const fetchFn = createStaticFetch(async () => postings);
    const response = await ask(fetchFn, "q=dbt&remote=remote&pageSize=2");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { total: number; hits: { id: string }[] };
    expect(body.total).toBe(2);
    const seven = (await (await ask(fetchFn, "postedWithin=7")).json()) as { total: number };
    expect(seven.total).toBe(4);
  });

  it("loads the postings once", async () => {
    let loads = 0;
    const fetchFn = createStaticFetch(async () => {
      loads += 1;
      return postings;
    });
    await ask(fetchFn, "q=dbt");
    await ask(fetchFn, "q=sql");
    expect(loads).toBe(1);
  });

  it("answers 400 with the field name for a bad parameter", async () => {
    const response = await ask(createStaticFetch(async () => postings), "remote=moon");
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { code: "invalid_param", message: "remote must be one of onsite, hybrid, remote", field: "remote" } });
  });

  it("answers 503 when the file cannot be loaded, and tries again on the next search", async () => {
    let calls = 0;
    const fetchFn = createStaticFetch(async () => {
      calls += 1;
      if (calls === 1) throw new Error("offline");
      return postings;
    });
    expect((await ask(fetchFn, "q=dbt")).status).toBe(503);
    expect((await ask(fetchFn, "q=dbt")).status).toBe(200);
  });

  it("rejects when the request was already aborted", async () => {
    const control = new AbortController();
    control.abort();
    await expect(createStaticFetch(async () => postings)("/api/search?q=dbt", { signal: control.signal })).rejects.toThrow("aborted");
  });
});
