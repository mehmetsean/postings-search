import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseParams, type SearchParams } from "./params";

function parse(query: string) {
  return parseParams(new URLSearchParams(query));
}

function good(query: string): SearchParams {
  const result = parse(query);
  if (!result.ok) throw new Error(`Expected ok, got ${result.field}: ${result.message}`);
  return result.params;
}

function bad(query: string) {
  const result = parse(query);
  if (result.ok) throw new Error("Expected an error");
  return { field: result.field, message: result.message };
}

describe("parseParams zero-width q", () => {
  it.each(["%E2%80%8B", "%E2%80%8B%E2%80%8C%E2%80%8D%E2%81%A0", "%20%E2%80%8B%20"])("treats %s as an empty q", (raw) => {
    expect(good(`q=${raw}`).q).toBe("");
  });

  it("keeps zero-width characters inside a real word", () => {
    expect(good("q=a%E2%80%8Db").q).toBe("a\u200Db");
  });
});

describe("parseParams defaults and normalizing", () => {
  it("fills defaults for an empty query", () => {
    expect(good("")).toEqual({ q: "", skills: [], page: 1, pageSize: 20, sort: "relevance" });
  });

  it("trims q, collapses spaces and lowercases it", () => {
    expect(good("q=%20%20Data%20%20%20Analyst%20").q).toBe("data analyst");
  });

  it("lowercases, deduplicates and sorts skills", () => {
    expect(good("skills=SQL, Python,sql,Excel").skills).toEqual(["excel", "python", "sql"]);
  });

  it("reads every field", () => {
    const params = good(
      "q=bi&remote=hybrid&seniority=lead&location=%20Denver%20&skills=sql&salaryMin=1000&salaryMax=2000&postedWithin=30&page=2&pageSize=10&sort=date",
    );
    expect(params).toEqual({
      q: "bi",
      remote: "hybrid",
      seniority: "lead",
      location: "denver",
      skills: ["sql"],
      salaryMin: 1000,
      salaryMax: 2000,
      postedWithin: 30,
      page: 2,
      pageSize: 10,
      sort: "date",
    });
  });
});

describe("parseParams limits", () => {
  it("accepts the exact maximum of every limit", () => {
    const skills = Array.from({ length: 10 }, (_, i) => `s${i}`).join(",");
    const params = good(
      `q=${"a".repeat(200)}&location=${"b".repeat(80)}&skills=${skills}&salaryMin=10000000&salaryMax=10000000&postedWithin=365&page=20&pageSize=50`,
    );
    expect(params.q).toHaveLength(200);
    expect(params.location).toHaveLength(80);
    expect(params.skills).toHaveLength(10);
    expect(params.salaryMax).toBe(10000000);
    expect(params.page * params.pageSize).toBe(1000);
  });

  it("accepts the minimum of every limit", () => {
    const params = good("salaryMin=0&salaryMax=0&postedWithin=1&page=1&pageSize=1&location=a&skills=a");
    expect([params.salaryMin, params.postedWithin, params.pageSize]).toEqual([0, 1, 1]);
  });

  it("rejects values just past each limit", () => {
    expect(bad(`q=${"a".repeat(201)}`)).toEqual({ field: "q", message: "q must be 0 to 200 characters" });
    expect(bad(`location=${"a".repeat(81)}`).field).toBe("location");
    expect(bad("location=%20%20").message).toBe("location must be 1 to 80 characters");
    expect(bad("salaryMin=10000001").message).toBe("salaryMin must be a whole number from 0 to 10000000");
    expect(bad("salaryMax=-1").field).toBe("salaryMax");
    expect(bad("postedWithin=0").message).toBe("postedWithin must be a whole number from 1 to 365");
    expect(bad("postedWithin=366").field).toBe("postedWithin");
    expect(bad("page=0").message).toBe("page must be a whole number from 1 to 100");
    expect(bad("page=101").field).toBe("page");
    expect(bad("pageSize=51").message).toBe("pageSize must be a whole number from 1 to 50");
    expect(bad("pageSize=0").field).toBe("pageSize");
  });

  it("rejects page times pageSize above 1000", () => {
    expect(bad("page=21&pageSize=50")).toEqual({ field: "page", message: "page times pageSize must be at most 1000" });
    expect(good("page=100&pageSize=10").page).toBe(100);
  });

  it("rejects more than 10 skills and bad skill items", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => `s${i}`).join(",");
    expect(bad(`skills=${eleven}`)).toEqual({ field: "skills", message: "skills must have at most 10 items" });
    expect(bad("skills=a,,b").message).toBe("skills items must be 1 to 40 characters");
    expect(bad("skills=").field).toBe("skills");
    expect(bad(`skills=${"a".repeat(41)}`).field).toBe("skills");
    expect(good(`skills=${"a".repeat(40)}`).skills).toHaveLength(1);
  });

  it("rejects salaryMax below salaryMin and allows equal", () => {
    expect(bad("salaryMin=5000&salaryMax=4999")).toEqual({
      field: "salaryMax",
      message: "salaryMax must not be below salaryMin",
    });
    expect(good("salaryMin=5000&salaryMax=5000").salaryMax).toBe(5000);
  });
});

describe("parseParams type errors", () => {
  it("rejects non integers", () => {
    for (const value of ["1.5", "abc", "", "-3", "1e3", "+4", " 5", "12345678901234567890"]) {
      expect(bad(`page=${encodeURIComponent(value)}`).field).toBe("page");
    }
  });

  it("rejects enum values that are not listed, including other case", () => {
    expect(bad("remote=Remote")).toEqual({ field: "remote", message: "remote must be one of onsite, hybrid, remote" });
    expect(bad("seniority=boss").field).toBe("seniority");
    expect(bad("sort=price").message).toBe("sort must be one of relevance, date");
    expect(good("seniority=lead").seniority).toBe("lead");
  });

  it("normalizes location like q", () => {
    expect(good("location=%20Portland%20%20ME%20").location).toBe("portland me");
  });

  it("rejects NUL and control characters in q, location and skills", () => {
    for (const code of ["%00", "%01", "%09", "%0A", "%1F", "%7F", "%C2%85"]) {
      expect(bad(`q=a${code}b`)).toEqual({ field: "q", message: "q must not contain control characters" });
      expect(bad(`location=a${code}b`).field).toBe("location");
      expect(bad(`skills=a${code}b`).field).toBe("skills");
    }
  });

  it("rejects bidi controls and the byte order mark", () => {
    const codes = ["%E2%80%AA", "%E2%80%AB", "%E2%80%AC", "%E2%80%AD", "%E2%80%AE", "%E2%81%A6", "%E2%81%A7", "%E2%81%A8", "%E2%81%A9", "%EF%BB%BF"];
    for (const code of codes) {
      expect(bad(`q=a${code}b`)).toEqual({ field: "q", message: "q must not contain control characters" });
      expect(bad(`location=a${code}b`).field).toBe("location");
      expect(bad(`skills=a${code}b`).field).toBe("skills");
    }
  });

  it("allows the zero-width joiner and non-joiner", () => {
    expect(good("q=a%E2%80%8Cb").q).toBe("a\u200cb");
    expect(good("q=a%E2%80%8Db").q).toBe("a\u200db");
    expect(good("location=a%E2%80%8Db").location).toBe("a\u200db");
    expect(good("skills=a%E2%80%8Cb").skills).toEqual(["a\u200cb"]);
  });

  it("passes on an error that is not a field error", () => {
    const broken = { keys: () => { throw new TypeError("broken"); } } as unknown as URLSearchParams;
    expect(() => parseParams(broken)).toThrow(new TypeError("broken"));
  });

  it("rejects unknown keys and repeated keys", () => {
    expect(bad("foo=1")).toEqual({ field: "foo", message: "foo is not a known parameter" });
    expect(bad("q=a&q=b")).toEqual({ field: "q", message: "q must not be repeated" });
    expect(bad("skills=a&skills=b").field).toBe("skills");
    expect(bad(`${"k".repeat(200)}=1`).field).toHaveLength(80);
    expect(bad("=1").field).toBe("(empty)");
  });
});

const names = ["q", "remote", "seniority", "location", "skills", "salaryMin", "salaryMax", "postedWithin", "page", "pageSize", "sort", "zzz"];
const anyPair = fc.tuple(fc.oneof(fc.constantFrom(...names), fc.string()), fc.oneof(fc.string(), fc.nat().map(String)));

describe("parseParams properties", () => {
  it("never throws and gives a valid object or a field error", () => {
    let ok = 0;
    let failed = 0;
    fc.assert(
      fc.property(fc.array(anyPair, { maxLength: 6 }), (pairs) => {
        const result = parseParams(new URLSearchParams(pairs));
        if (result.ok) {
          ok += 1;
          expect(result.params.page * result.params.pageSize).toBeLessThanOrEqual(1000);
          expect(result.params.skills).toEqual([...new Set(result.params.skills)].sort());
        } else {
          failed += 1;
          expect(result.field.length).toBeGreaterThan(0);
          expect(result.message.startsWith(result.field)).toBe(true);
        }
      }),
      { numRuns: 500 },
    );
    expect(ok).toBeGreaterThan(0);
    expect(failed).toBeGreaterThan(0);
  });
});
