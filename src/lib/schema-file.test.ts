import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePostings, postingSchema } from "./posting";

type Prop = {
  type?: string | string[];
  enum?: string[];
  minLength?: number;
  maxLength?: number;
  maxItems?: number;
  minimum?: number;
  maximum?: number;
};

const file = JSON.parse(readFileSync("data/schema/posting.schema.json", "utf8")) as {
  required: string[];
  additionalProperties: boolean;
  properties: Record<string, Prop>;
};

const names = Object.keys(file.properties);

const base = {
  id: "test-0001-record",
  title: "Test Analyst",
  company: "Example Test Co",
  location: "Denver, CO",
  remote_policy: "remote",
  seniority: "mid",
  salary_min: 1,
  salary_max: 2,
  currency: "USD",
  skills: ["sql"],
  years_experience: 1,
  posted_date: "2026-11-01",
  source: "synthetic",
  url: "https://example.com/jobs/1",
  description: "Text.",
};

function accepts(field: string, value: unknown): boolean {
  return postingSchema.safeParse({ ...base, [field]: value }).success;
}

describe("posting schema file", () => {
  it("has the same keys as the zod schema", () => {
    expect(Object.keys(postingSchema.shape).sort()).toEqual([...names].sort());
    expect([...file.required].sort()).toEqual([...names].sort());
    expect(names).toHaveLength(15);
    expect(file.additionalProperties).toBe(false);
  });

  it("has the same enum values", () => {
    const enums = names.filter((n) => file.properties[n]?.enum);
    expect(enums).toEqual(["remote_policy", "seniority", "currency", "source"]);
    for (const name of enums) {
      for (const value of file.properties[name]?.enum ?? []) {
        expect(accepts(name, value)).toBe(true);
      }
      expect(accepts(name, "other")).toBe(false);
    }
  });

  it("has the same nullable fields", () => {
    const nullable = names.filter((n) => Array.isArray(file.properties[n]?.type));
    expect(nullable).toEqual(["salary_min", "salary_max", "years_experience"]);
    for (const name of names) {
      expect(accepts(name, null)).toBe(nullable.includes(name));
    }
  });

  it("has the same text length limits", () => {
    const limited = names.filter((n) => file.properties[n]?.maxLength);
    expect(limited).toEqual(["title", "company", "location", "description"]);
    for (const name of limited) {
      const max = file.properties[name]?.maxLength ?? 0;
      expect(accepts(name, "x".repeat(max))).toBe(true);
      expect(accepts(name, "x".repeat(max + 1))).toBe(false);
      expect(accepts(name, "")).toBe(false);
    }
  });

  it("has the same skills and number limits", () => {
    const maxItems = file.properties.skills?.maxItems ?? 0;
    const many = (n: number) => Array.from({ length: n }, (_, i) => `s${i}`);
    expect(accepts("skills", many(maxItems))).toBe(true);
    expect(accepts("skills", many(maxItems + 1))).toBe(false);
    expect(accepts("skills", ["x".repeat(40)])).toBe(true);
    expect(accepts("skills", ["x".repeat(41)])).toBe(false);
    const maxYears = file.properties.years_experience?.maximum ?? 0;
    expect(accepts("years_experience", maxYears)).toBe(true);
    expect(accepts("years_experience", maxYears + 1)).toBe(false);
    expect(accepts("salary_min", 0)).toBe(true);
    expect(accepts("salary_min", -1)).toBe(false);
    expect(accepts("salary_min", 1.5)).toBe(false);
  });

  it("has the same id pattern", () => {
    expect(accepts("id", "a".repeat(8))).toBe(true);
    expect(accepts("id", "a".repeat(64))).toBe(true);
    expect(accepts("id", "a".repeat(7))).toBe(false);
    expect(accepts("id", "a".repeat(65))).toBe(false);
    expect(accepts("id", "UPPER-case-id")).toBe(false);
  });

  it("is satisfied by the fixture", () => {
    const list = JSON.parse(readFileSync("data/fixture/postings.json", "utf8"));
    expect(parsePostings(list)).toHaveLength(24);
  });
});
