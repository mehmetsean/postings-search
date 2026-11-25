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

function badAt(index: number, patch: Record<string, unknown>) {
  const list: unknown[] = [good, { ...good, id: "test-0002-record" }, { ...good, id: "test-0003-record" }];
  list[index] = { ...(list[index] as object), ...patch };
  return list;
}

function withId(length: number): Posting {
  return { ...good, id: "a".repeat(length) };
}

describe("parsePostings", () => {
  it("accepts a valid list", () => {
    const result = parsePostings([good, { ...good, id: "test-0002-record" }]);
    expect(result).toHaveLength(2);
    expect(result[1]?.id).toBe("test-0002-record");
  });

  it("rejects a non array", () => {
    expect(() => parsePostings({ postings: [] })).toThrow(new Error("Postings must be a JSON array"));
    expect(() => parsePostings("text")).toThrow(new Error("Postings must be a JSON array"));
  });

  it("rejects an empty array", () => {
    expect(() => parsePostings([])).toThrow(new Error("Postings array is empty"));
  });

  it("names the record and field for a missing field", () => {
    const bad: Record<string, unknown> = { ...good, id: "test-0003-record" };
    delete bad.title;
    expect(() => parsePostings([good, { ...good, id: "test-0002-record" }, bad])).toThrow(
      new Error("Record 2, field title: Invalid input: expected string, received undefined"),
    );
  });

  it("names the field for a wrong type", () => {
    expect(() => parsePostings(badAt(1, { salary_min: "50000" }))).toThrow(
      new Error("Record 1, field salary_min: Invalid input: expected number, received string"),
    );
  });

  it("rejects a record that is not an object", () => {
    expect(() => parsePostings([good, 7])).toThrow(
      new Error("Record 1, field (record): Invalid input: expected object, received number"),
    );
  });

  it("rejects an unknown key", () => {
    expect(() => parsePostings([{ ...good, extra: 1 }])).toThrow(
      new Error('Record 0, field (record): Unrecognized key: "extra"'),
    );
  });

  it("rejects a bad enum value", () => {
    expect(() => parsePostings([{ ...good, seniority: "boss" }])).toThrow(
      new Error(
        'Record 0, field seniority: Invalid option: expected one of "intern"|"junior"|"mid"|"senior"|"staff"|"lead"',
      ),
    );
  });

  it("rejects duplicate skills", () => {
    expect(() => parsePostings([{ ...good, skills: ["sql", "sql"] }])).toThrow(
      new Error("Record 0, field skills: Skills must be unique"),
    );
  });

  it("rejects a duplicate id", () => {
    expect(() => parsePostings(badAt(2, { id: "test-0001-record" }))).toThrow(
      new Error("Record 2, field id: Duplicate id"),
    );
  });

  it("rejects salary min above salary max", () => {
    expect(() => parsePostings([{ ...good, salary_min: 90, salary_max: 80 }])).toThrow(
      new Error("Record 0, field salary_max: Salary min is above salary max"),
    );
  });

  it("accepts equal salaries and one null salary", () => {
    expect(parsePostings([{ ...good, salary_min: 80, salary_max: 80 }])).toHaveLength(1);
    expect(parsePostings([{ ...good, salary_min: null, salary_max: 5 }])).toHaveLength(1);
  });

  it("accepts http and https urls only", () => {
    expect(parsePostings([{ ...good, url: "http://example.com/a" }])).toHaveLength(1);
    expect(() => parsePostings([{ ...good, url: "ftp://example.com/a" }])).toThrow(
      new Error("Record 0, field url: Invalid URL"),
    );
    expect(() => parsePostings([{ ...good, url: "javascript:alert(1)" }])).toThrow(
      new Error("Record 0, field url: Invalid URL"),
    );
  });

  it("gives a clean error for a url that does not parse", () => {
    for (const url of ["https://", "https://[bad"]) {
      const result = postingSchema.safeParse({ ...good, url });
      expect(result.success).toBe(false);
      expect(result.error?.issues.map((issue) => [issue.path, issue.message])).toEqual([[["url"], "Invalid URL"]]);
      expect(() => parsePostings([{ ...good, url }])).toThrow(new Error("Record 0, field url: Invalid URL"));
    }
  });
});

describe("parsePostings text rules", () => {
  it("rejects blank text fields", () => {
    for (const field of ["title", "company", "location", "description"]) {
      expect(() => parsePostings([{ ...good, [field]: "   " }])).toThrow(
        new Error(`Record 0, field ${field}: Must not be blank`),
      );
    }
  });

  it("treats direction controls as blank", () => {
    const codes = [0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069];
    expect(codes).toHaveLength(9);
    for (const code of codes) {
      const ch = String.fromCharCode(code);
      expect(() => parsePostings([{ ...good, title: ` ${ch} ` }])).toThrow(
        new Error("Record 0, field title: Must not be blank"),
      );
    }
  });

  it("treats zero-width characters as blank", () => {
    const hidden = [0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x2060, 0xfeff].map((code) => String.fromCharCode(code));
    for (const ch of hidden) {
      expect(() => parsePostings([{ ...good, title: `${ch}${ch}` }])).toThrow(
        new Error("Record 0, field title: Must not be blank"),
      );
    }
    expect(() => parsePostings([{ ...good, company: ` ${hidden.join("")} ` }])).toThrow(
      new Error("Record 0, field company: Must not be blank"),
    );
    expect(() => parsePostings([{ ...good, skills: ["sql", hidden[0]] }])).toThrow(
      new Error("Record 0, field skills.1: Must not be blank"),
    );
    expect(parsePostings([{ ...good, title: `A${hidden[0]}B` }])[0]?.title).toBe(`A${hidden[0]}B`);
  });

  it("rejects a blank skill", () => {
    expect(() => parsePostings([{ ...good, skills: ["sql", " "] }])).toThrow(
      new Error("Record 0, field skills.1: Must not be blank"),
    );
  });

  it("keeps the stored text as given", () => {
    expect(parsePostings([{ ...good, title: " Padded " }])[0]?.title).toBe(" Padded ");
  });

  it("rejects NUL in text fields and skills", () => {
    for (const field of ["title", "company", "location", "description"]) {
      expect(() => parsePostings([{ ...good, [field]: "a\0b" }])).toThrow(
        new Error(`Record 0, field ${field}: Must not contain a NUL character`),
      );
    }
    expect(() => parsePostings([{ ...good, skills: ["a\0b"] }])).toThrow(
      new Error("Record 0, field skills.0: Must not contain a NUL character"),
    );
  });

  it("rejects skills that differ only by case", () => {
    expect(() => parsePostings([{ ...good, skills: ["SQL", "sql"] }])).toThrow(
      new Error("Record 0, field skills: Skills must be unique"),
    );
  });

  it("rejects a url with a user name or password", () => {
    for (const url of ["https://user@example.com/a", "https://user:pw@example.com/a", "https://:pw@example.com/a"]) {
      expect(() => parsePostings([{ ...good, url }])).toThrow(
        new Error("Record 0, field url: URL must not contain a user name or password"),
      );
    }
  });
});

describe("parsePostings boundaries", () => {
  it("checks the id length", () => {
    expect(parsePostings([withId(8)])).toHaveLength(1);
    expect(parsePostings([withId(64)])).toHaveLength(1);
    expect(() => parsePostings([withId(7)])).toThrow(
      new Error("Record 0, field id: Invalid string: must match pattern /^[a-z0-9-]{8,64}$/"),
    );
    expect(() => parsePostings([withId(65)])).toThrow(
      new Error("Record 0, field id: Invalid string: must match pattern /^[a-z0-9-]{8,64}$/"),
    );
  });

  it("checks the title length", () => {
    expect(parsePostings([{ ...good, title: "x".repeat(200) }])).toHaveLength(1);
    expect(() => parsePostings([{ ...good, title: "x".repeat(201) }])).toThrow(
      new Error("Record 0, field title: Too big: expected string to have <=200 characters"),
    );
  });

  it("checks the skills count", () => {
    const skills = (n: number) => Array.from({ length: n }, (_, i) => `skill${i}`);
    expect(parsePostings([{ ...good, skills: skills(40) }])).toHaveLength(1);
    expect(() => parsePostings([{ ...good, skills: skills(41) }])).toThrow(
      new Error("Record 0, field skills: Too big: expected array to have <=40 items"),
    );
  });

  it("checks calendar dates", () => {
    expect(parsePostings([{ ...good, posted_date: "2024-02-29" }])).toHaveLength(1);
    for (const date of ["2026-02-30", "2026-02-29"]) {
      expect(() => parsePostings([{ ...good, posted_date: date }])).toThrow(
        new Error("Record 0, field posted_date: Invalid ISO date"),
      );
    }
  });
});

const text = (max: number) =>
  fc.string({ minLength: 1, maxLength: max }).filter((value) => value.trim() !== "");

const validRecord = fc.record({
  id: fc.stringMatching(/^[a-z0-9-]{8,64}$/),
  title: text(200),
  company: text(120),
  location: text(120),
  remote_policy: fc.constantFrom("onsite", "hybrid", "remote"),
  seniority: fc.constantFrom("intern", "junior", "mid", "senior", "staff", "lead"),
  salary_min: fc.option(fc.nat(500000), { nil: null }),
  salary_max: fc.option(fc.nat(500000), { nil: null }),
  currency: fc.constantFrom("USD", "EUR", "GBP"),
  skills: fc.uniqueArray(text(40), { maxLength: 10, selector: (item) => item.toLowerCase() }),
  years_experience: fc.option(fc.nat(40), { nil: null }),
  posted_date: fc
    .date({ min: new Date("2020-01-01"), max: new Date("2030-01-01"), noInvalidDate: true })
    .map((d) => d.toISOString().slice(0, 10)),
  source: fc.constantFrom("synthetic", "greenhouse", "lever", "ashby"),
  url: fc.nat().map((n) => `https://example.com/jobs/${n}`),
  description: text(500),
}).map((r) => {
  const both = r.salary_min !== null && r.salary_max !== null && r.salary_min > r.salary_max;
  return both ? { ...r, salary_min: r.salary_max, salary_max: r.salary_min } : r;
});

const fields = Object.keys(postingSchema.shape);

describe("parsePostings properties", () => {
  it("accepts every generated valid record", () => {
    fc.assert(fc.property(fc.uniqueArray(validRecord, { minLength: 1, maxLength: 5, selector: (r) => r.id }), (list) => {
      expect(parsePostings(list)).toHaveLength(list.length);
    }));
  });

  it("rejects a record with one field removed", () => {
    fc.assert(fc.property(validRecord, fc.constantFrom(...fields), (record, field) => {
      const bad: Record<string, unknown> = { ...record };
      delete bad[field];
      expect(() => parsePostings([bad])).toThrow(new RegExp(`^Record 0, field ${field}: `));
    }));
  });

  it("rejects a record with one field retyped", () => {
    fc.assert(fc.property(validRecord, fc.constantFrom(...fields), (record, field) => {
      const bad: Record<string, unknown> = { ...record, [field]: true };
      expect(() => parsePostings([bad])).toThrow(new RegExp(`^Record 0, field ${field}: `));
    }));
  });

  it("returns or throws a clean error for any input", () => {
    fc.assert(fc.property(fc.oneof(fc.anything(), fc.array(fc.anything())), (input) => {
      try {
        parsePostings(input);
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        const message = (error as Error).message;
        const top = ["Postings must be a JSON array", "Postings array is empty"];
        expect(top.includes(message) || message.startsWith("Record ")).toBe(true);
      }
    }));
  });
});
