import { z } from "zod";

const segment = z.object({ text: z.string(), mark: z.boolean() });
const fragments = z.array(z.array(segment));
const facet = z.object({ value: z.string(), count: z.number() });

const hit = z.object({
  id: z.string(),
  title: z.string(),
  company: z.string(),
  location: z.string(),
  remote: z.string(),
  seniority: z.string(),
  salaryMin: z.number().nullable(),
  salaryMax: z.number().nullable(),
  currency: z.string(),
  skills: z.array(z.string()),
  postedDate: z.string(),
  highlights: z.object({ title: fragments, description: fragments }),
});

const response = z.object({
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
  hits: z.array(hit),
  facets: z.object({ remote: z.array(facet), seniority: z.array(facet), skills: z.array(facet) }),
});

export type Hit = z.infer<typeof hit>;
export type Facet = z.infer<typeof facet>;
export type SearchData = z.infer<typeof response>;

export function parseSearchResponse(value: unknown): SearchData | null {
  const result = response.safeParse(value);
  return result.success ? result.data : null;
}

export function errorMessage(status: number): string {
  if (status === 429) return "Too many searches, wait a moment";
  if (status === 503) return "Search is unavailable";
  return "Something went wrong with the search";
}
