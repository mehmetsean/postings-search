import { toSegments, type Segment } from "./highlight";
import type { SearchParams } from "./params";

export type EsHit = {
  _source: Record<string, unknown>;
  highlight?: { title?: string[]; description?: string[] };
};

export type EsBucket = { key: string; doc_count: number };

export type EsResponse = {
  timed_out?: boolean;
  _shards?: { failed?: number };
  hits: { total: { value: number }; hits: EsHit[] };
  aggregations?: Record<string, { values: { buckets: EsBucket[] } }>;
};

export type Facet = { value: string; count: number };

export type SearchResponse = {
  total: number;
  page: number;
  pageSize: number;
  tookMs: number;
  cached: boolean;
  hits: Record<string, unknown>[];
  facets: { remote: Facet[]; seniority: Facet[]; skills: Facet[] };
};

function fragments(list: string[] | undefined): Segment[][] {
  return (list ?? []).map(toSegments);
}

export function mapHit(hit: EsHit): Record<string, unknown> {
  const s = hit._source;
  return {
    id: s.id,
    title: s.title,
    company: s.company,
    location: s.location,
    remote: s.remote_policy,
    seniority: s.seniority,
    salaryMin: s.salary_min ?? null,
    salaryMax: s.salary_max ?? null,
    currency: s.currency,
    skills: s.skills,
    postedDate: s.posted_date,
    highlights: {
      title: fragments(hit.highlight?.title),
      description: fragments(hit.highlight?.description),
    },
  };
}

function facet(es: EsResponse, name: string): Facet[] {
  return (es.aggregations?.[name]?.values?.buckets ?? []).map((b) => ({ value: b.key, count: b.doc_count }));
}

export function toResponse(es: EsResponse, params: SearchParams, tookMs: number): SearchResponse {
  return {
    total: es.hits.total.value,
    page: params.page,
    pageSize: params.pageSize,
    tookMs,
    cached: false,
    hits: es.hits.hits.map(mapHit),
    facets: { remote: facet(es, "remote"), seniority: facet(es, "seniority"), skills: facet(es, "skills") },
  };
}
