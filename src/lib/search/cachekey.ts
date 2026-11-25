import type { SearchParams } from "./params";

export const cacheTtlSeconds = 30;

export function cacheKey(p: SearchParams): string {
  const parts = [
    p.q,
    p.remote ?? null,
    p.seniority ?? null,
    p.location ?? null,
    p.skills,
    p.salaryMin ?? null,
    p.salaryMax ?? null,
    p.postedWithin ?? null,
    p.page,
    p.pageSize,
    p.sort,
  ];
  return `search:v1:${JSON.stringify(parts)}`;
}
