import { cacheKey, cacheTtlSeconds } from "./cachekey";
import { toResponse, type EsResponse, type SearchResponse } from "./mapper";
import { parseParams } from "./params";
import { buildQuery } from "./query";
import { checkRate, type Counter } from "./ratelimit";

export type Deps = {
  index: string;
  now: () => number;
  queryNow?: () => number;
  remoteAddress: (request: Request) => string;
  search: (body: Record<string, unknown>) => Promise<EsResponse>;
  cacheGet: (key: string) => Promise<string | null>;
  cacheSet: (key: string, value: string, ttlSeconds: number) => Promise<void>;
  counter: Counter;
};

const down = new Set(["ConnectionError", "TimeoutError", "NoLivingConnectionsError"]);

export function isUnavailable(error: unknown): boolean {
  const e = error as { name?: string; statusCode?: number } | null;
  return down.has(e?.name ?? "") || [502, 503, 504].includes(e?.statusCode ?? 0);
}

function fail(status: number, code: string, message: string, field?: string, headers?: HeadersInit): Response {
  const body = { error: { code, message, field: field ?? "" } };
  return Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
}

function checkShape(value: unknown): SearchResponse | null {
  const v = value as Partial<SearchResponse> | null;
  const ok = typeof v?.total === "number" && Array.isArray(v.hits) && typeof v.facets === "object" && v.facets !== null;
  return ok ? (value as SearchResponse) : null;
}

async function fromCache(deps: Deps, key: string): Promise<SearchResponse | null> {
  try {
    const raw = await deps.cacheGet(key);
    return raw === null ? null : checkShape(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function toCache(deps: Deps, key: string, value: SearchResponse): Promise<void> {
  try {
    await deps.cacheSet(key, JSON.stringify(value), cacheTtlSeconds);
  } catch {
    return;
  }
}

export async function handleSearch(request: Request, deps: Deps): Promise<Response> {
  const started = deps.now();
  const rate = await checkRate(deps.counter, deps.remoteAddress(request), started);
  if (!rate.allowed) {
    return fail(429, "rate_limited", "Too many requests", undefined, { "retry-after": String(rate.retryAfter) });
  }
  const parsed = parseParams(new URL(request.url).searchParams);
  if (!parsed.ok) return fail(400, "invalid_param", parsed.message, parsed.field);
  const key = cacheKey(parsed.params, deps.index);
  const hit = await fromCache(deps, key);
  if (hit !== null) {
    return Response.json({ ...hit, cached: true, tookMs: deps.now() - started }, { headers: { "cache-control": "no-store" } });
  }
  try {
    const es = await deps.search(buildQuery(parsed.params, new Date(deps.queryNow?.() ?? started)));
    if (es.timed_out === true || (es._shards?.failed ?? 0) > 0) {
      return fail(503, "search_unavailable", "Search is not available");
    }
    const body = toResponse(es, parsed.params, deps.now() - started);
    await toCache(deps, key, body);
    return Response.json(body, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (isUnavailable(error)) return fail(503, "search_unavailable", "Search is not available");
    console.error("search failed:", (error as Error).message);
    return fail(500, "internal", "Something went wrong");
  }
}
