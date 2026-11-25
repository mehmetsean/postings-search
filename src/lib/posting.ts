import { z } from "zod";

export const remotePolicies = ["onsite", "hybrid", "remote"] as const;
export const seniorities = ["intern", "junior", "mid", "senior", "staff", "lead"] as const;
export const currencies = ["USD", "EUR", "GBP"] as const;
export const sources = ["synthetic", "greenhouse", "lever", "ashby"] as const;

export const idPattern = /^[a-z0-9-]{8,64}$/;

const hidden = /[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g;

export function isBlank(value: string): boolean {
  return value.replace(hidden, "").trim() === "";
}

function hasNoLogin(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.username === "" && parsed.password === "";
  } catch {
    return true;
  }
}

function text(max: number) {
  return z
    .string()
    .min(1)
    .max(max)
    .refine((value) => !isBlank(value), "Must not be blank")
    .refine((value) => !value.includes("\0"), "Must not contain a NUL character");
}

const money = z.number().int().min(0).nullable();

export const postingSchema = z
  .strictObject({
    id: z.string().regex(idPattern),
    title: text(200),
    company: text(120),
    location: text(120),
    remote_policy: z.enum(remotePolicies),
    seniority: z.enum(seniorities),
    salary_min: money,
    salary_max: money,
    currency: z.enum(currencies),
    skills: z
      .array(text(40))
      .max(40)
      .refine(
        (list) => new Set(list.map((item) => item.toLowerCase())).size === list.length,
        "Skills must be unique",
      ),
    years_experience: z.number().int().min(0).max(40).nullable(),
    posted_date: z.iso.date(),
    source: z.enum(sources),
    url: z
      .url({ protocol: /^https?$/ })
      .refine(hasNoLogin, "URL must not contain a user name or password"),
    description: text(20000),
  })
  .refine(
    (p) => p.salary_min === null || p.salary_max === null || p.salary_min <= p.salary_max,
    { message: "Salary min is above salary max", path: ["salary_max"] },
  );

export type Posting = z.infer<typeof postingSchema>;

function fieldName(path: PropertyKey[]): string {
  return path.length === 0 ? "(record)" : path.map(String).join(".");
}

export function parsePosting(record: unknown, where: string): Posting {
  const result = postingSchema.safeParse(record);
  if (result.success) return result.data;
  const first = result.error.issues.map(
    (issue) => `${where}, field ${fieldName(issue.path)}: ${issue.message}`,
  )[0];
  throw new Error(first);
}

export function parsePostings(json: unknown): Posting[] {
  if (!Array.isArray(json)) {
    throw new Error("Postings must be a JSON array");
  }
  if (json.length === 0) {
    throw new Error("Postings array is empty");
  }
  const seen = new Set<string>();
  return json.map((record, index) => {
    const posting = parsePosting(record, `Record ${index}`);
    if (seen.has(posting.id)) {
      throw new Error(`Record ${index}, field id: Duplicate id`);
    }
    seen.add(posting.id);
    return posting;
  });
}
