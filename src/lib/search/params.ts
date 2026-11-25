import { remotePolicies, seniorities } from "../posting";

export const maxWindow = 1000;
export const sorts = ["relevance", "date"] as const;

export type SearchParams = {
  q: string;
  remote?: (typeof remotePolicies)[number];
  seniority?: (typeof seniorities)[number];
  location?: string;
  skills: string[];
  salaryMin?: number;
  salaryMax?: number;
  postedWithin?: number;
  page: number;
  pageSize: number;
  sort: (typeof sorts)[number];
};

export type ParseResult =
  | { ok: true; params: SearchParams }
  | { ok: false; field: string; message: string };

const known = [
  "q",
  "remote",
  "seniority",
  "location",
  "skills",
  "salaryMin",
  "salaryMax",
  "postedWithin",
  "page",
  "pageSize",
  "sort",
];

class FieldError extends Error {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message);
  }
}

function fail(field: string, rule: string): never {
  throw new FieldError(field, `${field} ${rule}`);
}

function integer(input: URLSearchParams, field: string, min: number, max: number): number | undefined {
  const raw = input.get(field);
  if (raw === null) return undefined;
  const value = /^[0-9]{1,9}$/.test(raw) ? Number(raw) : -1;
  if (value < min || value > max) fail(field, `must be a whole number from ${min} to ${max}`);
  return value;
}

function oneOf<T extends string>(input: URLSearchParams, field: string, list: readonly T[]): T | undefined {
  const raw = input.get(field);
  if (raw === null) return undefined;
  const found = list.find((item) => item === raw);
  if (found === undefined) fail(field, `must be one of ${list.join(", ")}`);
  return found;
}

function noControl(field: string, raw: string): void {
  if (/[\p{Cc}\u202A-\u202E\u2066-\u2069\uFEFF]/u.test(raw)) fail(field, "must not contain control characters");
}

function text(input: URLSearchParams, field: string, min: number, max: number): string | undefined {
  const raw = input.get(field);
  if (raw === null) return undefined;
  noControl(field, raw);
  const value = raw.trim().replace(/\s+/g, " ").toLowerCase();
  if (value.length < min || value.length > max) fail(field, `must be ${min} to ${max} characters`);
  return value;
}

function emptyQ(value: string): string {
  return /^[\u200B-\u200D\u2060]*$/.test(value) ? "" : value;
}

function skillList(input: URLSearchParams): string[] {
  const raw = input.get("skills");
  if (raw === null) return [];
  noControl("skills", raw);
  const items = raw.split(",").map((item) => item.trim().toLowerCase());
  if (items.length > 10) fail("skills", "must have at most 10 items");
  if (items.some((item) => item.length < 1 || item.length > 40)) fail("skills", "items must be 1 to 40 characters");
  return [...new Set(items)].sort();
}

function checkKeys(input: URLSearchParams): void {
  for (const key of input.keys()) {
    const name = key === "" ? "(empty)" : key.slice(0, 80);
    if (!known.includes(key)) fail(name, "is not a known parameter");
    if (input.getAll(key).length > 1) fail(name, "must not be repeated");
  }
}

function build(input: URLSearchParams): SearchParams {
  checkKeys(input);
  const params: SearchParams = {
    q: emptyQ(text(input, "q", 0, 200) ?? ""),
    remote: oneOf(input, "remote", remotePolicies),
    seniority: oneOf(input, "seniority", seniorities),
    location: text(input, "location", 1, 80),
    skills: skillList(input),
    salaryMin: integer(input, "salaryMin", 0, 10000000),
    salaryMax: integer(input, "salaryMax", 0, 10000000),
    postedWithin: integer(input, "postedWithin", 1, 365),
    page: integer(input, "page", 1, 100) ?? 1,
    pageSize: integer(input, "pageSize", 1, 50) ?? 20,
    sort: oneOf(input, "sort", sorts) ?? "relevance",
  };
  if (params.salaryMin !== undefined && params.salaryMax !== undefined && params.salaryMax < params.salaryMin) {
    fail("salaryMax", "must not be below salaryMin");
  }
  if (params.page * params.pageSize > maxWindow) fail("page", `times pageSize must be at most ${maxWindow}`);
  return params;
}

export function parseParams(input: URLSearchParams): ParseResult {
  try {
    return { ok: true, params: build(input) };
  } catch (error) {
    if (error instanceof FieldError) return { ok: false, field: error.field, message: error.message };
    throw error;
  }
}
