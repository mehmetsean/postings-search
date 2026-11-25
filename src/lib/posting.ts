import { z } from "zod";

export const remotePolicies = ["onsite", "hybrid", "remote"] as const;
export const seniorities = ["intern", "junior", "mid", "senior", "staff", "lead"] as const;
export const currencies = ["USD", "EUR", "GBP"] as const;
export const sources = ["synthetic", "greenhouse", "lever", "ashby"] as const;

const money = z.number().int().min(0).nullable();

export const postingSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{8,64}$/),
  title: z.string().min(1).max(200),
  company: z.string().min(1).max(120),
  location: z.string().min(1).max(120),
  remote_policy: z.enum(remotePolicies),
  seniority: z.enum(seniorities),
  salary_min: money,
  salary_max: money,
  currency: z.enum(currencies),
  skills: z
    .array(z.string().min(1).max(40))
    .max(40)
    .refine((list) => new Set(list).size === list.length, "Skills must be unique"),
  years_experience: z.number().int().min(0).max(40).nullable(),
  posted_date: z.iso.date(),
  source: z.enum(sources),
  url: z.url(),
  description: z.string().min(1).max(20000),
});

export type Posting = z.infer<typeof postingSchema>;

function fieldName(path: PropertyKey[]): string {
  return path.length === 0 ? "(record)" : path.map(String).join(".");
}

export function parsePostings(json: unknown): Posting[] {
  if (!Array.isArray(json)) {
    throw new Error("Postings must be a JSON array");
  }
  if (json.length === 0) {
    throw new Error("Postings array is empty");
  }
  return json.map((record, index) => {
    const result = postingSchema.safeParse(record);
    if (result.success) return result.data;
    const first = result.error.issues.map(
      (issue) => `Record ${index}, field ${fieldName(issue.path)}: ${issue.message}`,
    )[0];
    throw new Error(first);
  });
}
