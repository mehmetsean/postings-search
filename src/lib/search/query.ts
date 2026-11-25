import type { SearchParams } from "./params";

export const preTag = "<mark>";
export const postTag = "</mark>";
export const sourceFields = [
  "id",
  "title",
  "company",
  "location",
  "remote_policy",
  "seniority",
  "salary_min",
  "salary_max",
  "currency",
  "skills",
  "posted_date",
];

type Clause = Record<string, unknown>;

const dayMs = 24 * 60 * 60 * 1000;

export function cutoffDate(now: Date, days: number): string {
  return new Date(now.getTime() - days * dayMs).toISOString().slice(0, 10);
}

function salaryClauses(params: SearchParams): Clause[] {
  if (params.salaryMin === undefined && params.salaryMax === undefined) return [];
  const clauses: Clause[] = [
    { term: { currency: "USD" } },
    { exists: { field: "salary_min" } },
    { exists: { field: "salary_max" } },
  ];
  if (params.salaryMin !== undefined) clauses.push({ range: { salary_max: { gte: params.salaryMin } } });
  if (params.salaryMax !== undefined) clauses.push({ range: { salary_min: { lte: params.salaryMax } } });
  return clauses;
}

function filters(params: SearchParams, now: Date): Clause[] {
  const list: Clause[] = [];
  if (params.remote !== undefined) list.push({ term: { remote_policy: params.remote } });
  if (params.seniority !== undefined) list.push({ term: { seniority: params.seniority } });
  if (params.location !== undefined) list.push({ match: { location: { query: params.location, operator: "and" } } });
  for (const skill of params.skills) list.push({ term: { skills: skill } });
  list.push(...salaryClauses(params));
  if (params.postedWithin !== undefined) {
    list.push({ range: { posted_date: { gte: cutoffDate(now, params.postedWithin) } } });
  }
  return list;
}

function textClause(q: string): Clause {
  if (q === "") return { match_all: {} };
  return { multi_match: { query: q, fields: ["title^3", "skills.text^2", "description"], operator: "and" } };
}

function sortClause(params: SearchParams): Clause[] {
  const first = params.sort === "date" ? { posted_date: "desc" } : { _score: "desc" };
  return [first, { id: "asc" }];
}

export function buildQuery(params: SearchParams, now: Date): Record<string, unknown> {
  return {
    query: { bool: { must: [textClause(params.q)], filter: filters(params, now) } },
    sort: sortClause(params),
    from: (params.page - 1) * params.pageSize,
    size: params.pageSize,
    track_total_hits: true,
    _source: sourceFields,
    highlight: {
      pre_tags: [preTag],
      post_tags: [postTag],
      encoder: "html",
      fields: {
        title: { number_of_fragments: 0 },
        description: { number_of_fragments: 2, fragment_size: 120 },
      },
    },
    aggs: {
      remote: { terms: { field: "remote_policy", size: 3 } },
      seniority: { terms: { field: "seniority", size: 6 } },
      skills: { terms: { field: "skills", size: 20 } },
    },
  };
}
