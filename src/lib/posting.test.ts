import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { parsePostings, postingSchema, type Posting } from "./posting";

const good: Posting = {
  id: "test-0001-record",
  title: "Test Analyst",
  company: "Example Test Co",
  location: "Denver, CO",
  remote_policy: "remote",
  seniority: "mid",
  salary_min: 50000,
  salary_max: null,
  currency: "USD",
  skills: ["sql", "python"],
  years_experience: null,
  posted_date: "2026-11-01",
  source: "synthetic",
  url: "https://example.com/jobs/1",
  description: "A short text.",
};

function parseError(input: unknown): string {
  try {
    parsePostings(input);
  } catch (error) {
    return (error as Error).message;
  }
  return "no error";
}

describe("parsePostings", () => {
  it("accepts a valid list", () => {
    const result = parsePostings([good, { ...good, id: "test-0002-record" }]);
    expect(result).toHaveLength(2);
    expect(result[1]?.id).toBe("test-0002-record");
  });

  it("rejects a non array", () => {
    expect(parseError({ postings: [] })).toBe("Postings must be a JSON array");
    expect(parseError("text")).toBe("Postings must be a JSON array");
  });

  it("rejects an empty array", () => {
    expect(parseError([])).toBe("Postings array is empty");
  });

  it("names the record and field for a missing field", () => {
    const bad: Record<string, unknown> = { ...good };
    delete bad.title;
    expect(parseError([good, good, bad])).toBe(
      "Record 2, field title: Invalid input: expected string, received undefined",
    );
  });

  it("names the field for a wrong type", () => {
    expect(parseError([good, { ...good, salary_min: "50000" }])).toBe(
      "Record 1, field salary_min: Invalid input: expected number, received string",
    );
  });

  it("rejects a record that is not an object", () => {
    expect(parseError([good, 7])).toBe(
      "Record 1, field (record): Invalid input: expected object, received number",
    );
  });

  it("rejects an unknown key", () => {
    expect(parseError([{ ...good, extra: 1 }])).toBe(
      'Record 0, field (record): Unrecognized key: "extra"',
    );
  });

  it("rejects a bad enum value", () => {
    expect(parseError([{ ...good, seniority: "boss" }])).toBe(
      'Record 0, field seniority: Invalid option: expected one of "intern"|"junior"|"mid"|"senior"|"staff"|"lead"',
    );
  });

  it("rejects duplicate skills", () => {
    expect(parseError([{ ...good, skills: ["sql", "sql"] }])).toBe(
      "Record 0, field skills: Skills must be unique",
    );
  });

  it("rejects an impossible date", () => {
    expect(parseError([{ ...good, posted_date: "2026-13-01" }])).toBe(
      "Record 0, field posted_date: Invalid ISO date",
    );
  });
});

const text = (max: number) => fc.string({ minLength: 1, maxLength: max });

const validRecord = fc.record({
  id: fc.stringMatching(/^[a-z0-9-]{8,64}$/),
  title: text(200),
  company: text(120),
  location: text(120),
  remote_policy: fc.constantFrom("onsite", "hybrid", "remote"),
  seniority: fc.constantFrom("intern", "junior", "mid", "senior", "staff", "lead"),
  salary_min: fc.option(fc.nat(1000000), { nil: null }),
  salary_max: fc.option(fc.nat(1000000), { nil: null }),
  currency: fc.constantFrom("USD", "EUR", "GBP"),
  skills: fc.uniqueArray(text(40), { maxLength: 10 }),
  years_experience: fc.option(fc.nat(40), { nil: null }),
  posted_date: fc
    .date({ min: new Date("2020-01-01"), max: new Date("2030-01-01"), noInvalidDate: true })
    .map((d) => d.toISOString().slice(0, 10)),
  source: fc.constantFrom("synthetic", "greenhouse", "lever", "ashby"),
  url: fc.nat().map((n) => `https://example.com/jobs/${n}`),
  description: text(500),
});

const fields = Object.keys(postingSchema.shape);

describe("parsePostings properties", () => {
  it("accepts every generated valid record", () => {
    fc.assert(fc.property(fc.array(validRecord, { minLength: 1, maxLength: 5 }), (list) => {
      expect(parsePostings(list)).toHaveLength(list.length);
    }));
  });

  it("rejects a record with one field removed", () => {
    fc.assert(fc.property(validRecord, fc.constantFrom(...fields), (record, field) => {
      const bad: Record<string, unknown> = { ...record };
      delete bad[field];
      expect(parseError([bad]).startsWith(`Record 0, field ${field}: `)).toBe(true);
    }));
  });

  it("rejects a record with one field retyped", () => {
    fc.assert(fc.property(validRecord, fc.constantFrom(...fields), (record, field) => {
      const bad: Record<string, unknown> = { ...record, [field]: true };
      expect(parseError([bad]).startsWith(`Record 0, field ${field}: `)).toBe(true);
    }));
  });
});
