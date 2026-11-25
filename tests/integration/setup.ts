import { loadBulk } from "../../src/lib/bulk";
import { handleSearch, type Deps } from "../../src/lib/search/handler";
import type { Posting } from "../../src/lib/posting";
import { bulkLoad, createIndex } from "../../src/lib/search/load";
import { createServices, type Services } from "../../src/lib/search/services";

export const esUrl = process.env.ES_URL;
export const redisUrl = process.env.REDIS_URL ?? "redis://127.0.0.1:6379/1";
export const enabled = esUrl !== undefined && esUrl !== "";
export const fixedNow = Date.parse("2026-11-16T12:00:00Z");

if (enabled && !redisUrl.endsWith("/1")) {
  throw new Error("REDIS_URL must end in /1: the tests empty that database");
}

if (!enabled) {
  console.warn("Integration tests skipped: ES_URL is not set. Run npm run services:up, then npm run check.");
}

export function openServices(index: string, redis: string = redisUrl, es: string = esUrl ?? ""): Services {
  return createServices({ esUrl: es, redisUrl: redis, index });
}

export async function loadFixtureInto(services: Services, index: string, extra: Posting[] = []): Promise<void> {
  const entries = [...loadBulk(index), ...extra.map((posting) => ({ index, posting }))];
  await createIndex(services.es, index);
  await bulkLoad(services.es, entries);
}

export function withClock(services: Services, address: string): Deps {
  return { ...services.deps, now: () => fixedNow, remoteAddress: () => address };
}

export function get(deps: Deps, query: string): Promise<Response> {
  return handleSearch(new Request(`http://localhost/api/search?${query}`), deps);
}

export async function ids(deps: Deps, query: string): Promise<string[]> {
  const response = await get(deps, query);
  const body = (await response.json()) as { hits: { id: string }[] };
  return body.hits.map((hit) => hit.id.slice(0, 7));
}
