import { afterEach, describe, expect, it, vi } from "vitest";
import { createDebounce, createLoader, searchTimeoutMs, type LoadResult } from "./loader";

const good = {
  total: 0,
  page: 1,
  pageSize: 10,
  hits: [],
  facets: { remote: [], seniority: [], skills: [] },
};

type Pending = { url: string; signal: AbortSignal | undefined; finish: (response: Response) => void; fail: (error: Error) => void };

function fakeFetch() {
  const pending: Pending[] = [];
  const fn = (url: string, init?: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      pending.push({ url, signal: init?.signal ?? undefined, finish: resolve, fail: reject });
    });
  return { fn, pending };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("createLoader", () => {
  it("asks the API with the query and reports ok", async () => {
    const { fn, pending } = fakeFetch();
    const results: LoadResult[] = [];
    createLoader(fn, (r) => results.push(r)).load("q=dbt");
    expect(pending[0]?.url).toBe("/api/search?q=dbt");
    pending[0]?.finish(json({ ...good, total: 2 }));
    await settle();
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ kind: "ok", data: { total: 2 } });
  });

  it("aborts the older request when a newer one starts", () => {
    const { fn, pending } = fakeFetch();
    const loader = createLoader(fn, () => undefined);
    loader.load("q=a");
    loader.load("q=ab");
    expect(pending[0]?.signal?.aborted).toBe(true);
    expect(pending[1]?.signal?.aborted).toBe(false);
  });

  it("never lets an older answer replace a newer one, even if the old fetch ignores the abort", async () => {
    const { fn, pending } = fakeFetch();
    const results: LoadResult[] = [];
    const loader = createLoader(fn, (r) => results.push(r));
    loader.load("q=a");
    loader.load("q=ab");
    pending[1]?.finish(json({ ...good, total: 2 }));
    await settle();
    pending[0]?.finish(json({ ...good, total: 1 }));
    await settle();
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ kind: "ok", data: { total: 2 } });
  });

  it("drops an older error that arrives after a newer answer", async () => {
    const { fn, pending } = fakeFetch();
    const results: LoadResult[] = [];
    const loader = createLoader(fn, (r) => results.push(r));
    loader.load("q=a");
    loader.load("q=ab");
    pending[1]?.finish(json(good));
    await settle();
    pending[0]?.fail(new DOMException("aborted", "AbortError"));
    await settle();
    expect(results).toHaveLength(1);
    expect(results[0]?.kind).toBe("ok");
  });

  it("reports nothing after cancel", async () => {
    const { fn, pending } = fakeFetch();
    const results: LoadResult[] = [];
    const loader = createLoader(fn, (r) => results.push(r));
    loader.load("q=a");
    loader.cancel();
    expect(pending[0]?.signal?.aborted).toBe(true);
    pending[0]?.finish(json(good));
    await settle();
    expect(results).toEqual([]);
  });

  it.each([
    [429, "Too many searches, wait a moment"],
    [503, "Search is unavailable"],
    [500, "Something went wrong with the search"],
    [400, "Something went wrong with the search"],
  ])("maps status %i to a message", async (status, message) => {
    const { fn, pending } = fakeFetch();
    const results: LoadResult[] = [];
    createLoader(fn, (r) => results.push(r)).load("");
    pending[0]?.finish(json({ error: { code: "x", message: "m", field: "" } }, status));
    await settle();
    expect(results[0]).toEqual({ kind: "error", status, message });
  });

  it("reports a network failure as status 0", async () => {
    const { fn, pending } = fakeFetch();
    const results: LoadResult[] = [];
    createLoader(fn, (r) => results.push(r)).load("");
    pending[0]?.fail(new TypeError("failed to fetch"));
    await settle();
    expect(results[0]).toEqual({ kind: "error", status: 0, message: "Something went wrong with the search" });
  });

  it("reports a 200 with a wrong shape as an error", async () => {
    const { fn, pending } = fakeFetch();
    const results: LoadResult[] = [];
    createLoader(fn, (r) => results.push(r)).load("");
    pending[0]?.finish(json({ nothing: true }));
    await settle();
    expect(results[0]).toMatchObject({ kind: "error", status: 200 });
  });

  it("reports a body that is not JSON as an error", async () => {
    const { fn, pending } = fakeFetch();
    const results: LoadResult[] = [];
    createLoader(fn, (r) => results.push(r)).load("");
    pending[0]?.finish(new Response("<html>", { status: 502 }));
    await settle();
    expect(results[0]).toMatchObject({ kind: "error", status: 502 });
  });
});

describe("createLoader timeout", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives up after 10 seconds with no answer, aborts and reports an error", async () => {
    vi.useFakeTimers();
    const { fn, pending } = fakeFetch();
    const results: LoadResult[] = [];
    createLoader(fn, (r) => results.push(r)).load("q=a");
    await vi.advanceTimersByTimeAsync(9999);
    expect(results).toEqual([]);
    expect(pending[0]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(searchTimeoutMs).toBe(10000);
    expect(pending[0]?.signal?.aborted).toBe(true);
    expect(results).toEqual([{ kind: "error", status: 0, message: "Something went wrong with the search" }]);
  });

  it("an answer before the limit stops the timer", async () => {
    vi.useFakeTimers();
    const { fn, pending } = fakeFetch();
    const results: LoadResult[] = [];
    createLoader(fn, (r) => results.push(r)).load("q=a");
    await vi.advanceTimersByTimeAsync(9000);
    pending[0]?.finish(json({ ...good, total: 3 }));
    await vi.advanceTimersByTimeAsync(5000);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ kind: "ok", data: { total: 3 } });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("the timer of an older request does not report after a newer one", async () => {
    vi.useFakeTimers();
    const { fn, pending } = fakeFetch();
    const results: LoadResult[] = [];
    const loader = createLoader(fn, (r) => results.push(r));
    loader.load("q=a");
    await vi.advanceTimersByTimeAsync(5000);
    loader.load("q=ab");
    pending[1]?.finish(json(good));
    await vi.advanceTimersByTimeAsync(20000);
    expect(results).toEqual([{ kind: "ok", data: good }]);
  });

  it("reports nothing when cancelled before the limit", async () => {
    vi.useFakeTimers();
    const { fn } = fakeFetch();
    const results: LoadResult[] = [];
    const loader = createLoader(fn, (r) => results.push(r));
    loader.load("q=a");
    loader.cancel();
    await vi.advanceTimersByTimeAsync(20000);
    expect(results).toEqual([]);
  });
});

describe("createDebounce", () => {
  afterEach(() => vi.useRealTimers());

  it("calls once with the last value after the delay", () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    const debounced = createDebounce((value: string) => seen.push(value), 250);
    debounced.call("a");
    vi.advanceTimersByTime(200);
    debounced.call("ab");
    vi.advanceTimersByTime(249);
    expect(seen).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(seen).toEqual(["ab"]);
  });

  it("flush calls at once and the timer does not call again", () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    const debounced = createDebounce((value: string) => seen.push(value), 250);
    debounced.call("a");
    debounced.flush();
    expect(seen).toEqual(["a"]);
    vi.advanceTimersByTime(1000);
    expect(seen).toEqual(["a"]);
  });

  it("flush with nothing waiting does nothing", () => {
    const seen: string[] = [];
    createDebounce((value: string) => seen.push(value), 250).flush();
    expect(seen).toEqual([]);
  });

  it("pending shows the waiting value until it fires or is cancelled", () => {
    vi.useFakeTimers();
    const debounced = createDebounce((value: string) => value, 250);
    expect(debounced.pending()).toBeUndefined();
    debounced.call("a");
    expect(debounced.pending()).toBe("a");
    vi.advanceTimersByTime(250);
    expect(debounced.pending()).toBeUndefined();
    debounced.call("b");
    debounced.cancel();
    expect(debounced.pending()).toBeUndefined();
  });

  it("cancel drops the waiting call", () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    const debounced = createDebounce((value: string) => seen.push(value), 250);
    debounced.call("a");
    debounced.cancel();
    vi.advanceTimersByTime(1000);
    expect(seen).toEqual([]);
  });
});
