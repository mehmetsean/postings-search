import type { Posting } from "../posting";
import { parseParams } from "../search/params";
import type { FetchFn } from "../ui/loader";
import { prepare, type Doc } from "./filter";
import { searchDocs } from "./respond";

export function latestDate(postings: Posting[]): Date {
  const newest = postings.reduce((best, p) => (p.posted_date > best ? p.posted_date : best), "0000-01-01");
  return new Date(`${newest}T00:00:00Z`);
}

function fail(status: number, code: string, message: string, field = ""): Response {
  return Response.json({ error: { code, message, field } }, { status });
}

export function createStaticFetch(load: () => Promise<Posting[]>): FetchFn {
  let loaded: Promise<{ docs: Doc[]; now: Date }> | null = null;

  function ready(): Promise<{ docs: Doc[]; now: Date }> {
    loaded ??= load().then((postings) => ({ docs: prepare(postings), now: latestDate(postings) }));
    return loaded;
  }

  return async (url, init) => {
    if (init?.signal?.aborted) throw new Error("aborted");
    const parsed = parseParams(new URL(url, "http://static.local").searchParams);
    if (!parsed.ok) return fail(400, "invalid_param", parsed.message, parsed.field);
    const started = Date.now();
    try {
      const { docs, now } = await ready();
      const body = searchDocs(docs, parsed.params, now);
      return Response.json({ ...body, tookMs: Date.now() - started });
    } catch {
      loaded = null;
      return fail(503, "search_unavailable", "Search is not available");
    }
  };
}
