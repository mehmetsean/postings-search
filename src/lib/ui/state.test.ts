import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseParams } from "../search/params";
import { apiQuery, emptyState, normalizeQ, readSalary, readState, stateToQuery, withChange, pageSize, lastPage, maxWindow, type UiState } from "./state";

const base: UiState = emptyState;

describe("lastPage", () => {
  it("rounds up and never gives less than 1", () => {
    expect(lastPage(0)).toBe(1);
    expect(lastPage(1)).toBe(1);
    expect(lastPage(10)).toBe(1);
    expect(lastPage(11)).toBe(2);
    expect(lastPage(24)).toBe(3);
  });

  it("stops at the last page the API allows and that page is accepted by the API", () => {
    expect(lastPage(maxWindow)).toBe(100);
    expect(lastPage(maxWindow + 1)).toBe(100);
    expect(lastPage(250000)).toBe(100);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5000000 }), (total) => {
        const page = lastPage(total);
        const parsed = parseParams(new URLSearchParams(`page=${page}&pageSize=${pageSize}`));
        expect(parsed.ok).toBe(true);
        expect(page).toBeLessThanOrEqual(100);
      }),
    );
  });
});

describe("readState", () => {
  it("gives the empty state for an empty query string", () => {
    expect(readState("")).toEqual(emptyState);
    expect(readState("?")).toEqual(emptyState);
  });

  it("reads every field", () => {
    const state = readState(
      "?q=data+analyst&remote=remote&seniority=senior&skills=sql,Python&salaryMin=50000&salaryMax=90000&postedWithin=30&sort=date&page=3",
    );
    expect(state).toEqual({
      q: "data analyst",
      remote: "remote",
      seniority: "senior",
      skills: ["python", "sql"],
      salaryMin: 50000,
      salaryMax: 90000,
      postedWithin: 30,
      sort: "date",
      page: 3,
    });
  });

  it("drops values the API would reject", () => {
    const state = readState("remote=moon&seniority=&salaryMin=-1&salaryMax=abc&postedWithin=0&sort=random&page=0&skills=,");
    expect(state).toEqual(emptyState);
  });

  it("drops a salaryMax below salaryMin", () => {
    expect(readState("salaryMin=90000&salaryMax=50000")).toEqual({ ...base, salaryMin: 90000 });
  });

  it("removes control characters and cuts q at 200 characters", () => {
    expect(readState("q=a%00b%07c").q).toBe("abc");
    expect(readState(`q=${"x".repeat(300)}`).q).toHaveLength(200);
  });

  it("lowercases q before it cuts, so a longer lowercase form stays at 200", () => {
    const q = new URLSearchParams({ q: "\u0130".repeat(150) }).toString();
    const state = readState(q);
    expect(state.q).toBe("i\u0307".repeat(100));
    expect(state.q).toHaveLength(200);
    expect(parseParams(new URLSearchParams(apiQuery(state)))).toMatchObject({ ok: true, params: { q: state.q } });
  });

  it("does not leave half of a surrogate pair at the cut", () => {
    expect(normalizeQ(`${"a".repeat(199)}\u{1F600}`)).toBe("a".repeat(199));
    expect(normalizeQ(`${"a".repeat(198)}\u{1F600}`)).toBe(`${"a".repeat(198)}\u{1F600}`);
  });

  it("trims a space left at the cut", () => {
    expect(normalizeQ(`${"a".repeat(199)} b`)).toBe("a".repeat(199));
  });

  it("lowercases q", () => {
    expect(readState("q=SQL+Data").q).toBe("sql data");
  });

  it("turns a tab or a new line into a space before it strips controls", () => {
    expect(readState("q=a%09b%0Ac%0D%0Ad").q).toBe("a b c d");
    expect(readState("skills=a%0Ab,c%09d").skills).toEqual(["a b", "c d"]);
  });

  it("keeps at most 10 skills", () => {
    const names = Array.from({ length: 12 }, (_, i) => `s${String(i).padStart(2, "0")}`);
    expect(readState(`skills=${names.join(",")}`).skills).toEqual(names.slice(0, 10));
  });

  it("uses the first value of a repeated key", () => {
    expect(readState("remote=hybrid&remote=remote").remote).toBe("hybrid");
  });
});

describe("stateToQuery", () => {
  it("is empty for the empty state", () => {
    expect(stateToQuery(emptyState)).toBe("");
  });

  it("omits defaults and keeps a fixed key order", () => {
    const state: UiState = { ...base, q: "dbt", remote: "remote", skills: ["sql", "python"], page: 2 };
    expect(stateToQuery(state)).toBe("q=dbt&remote=remote&skills=sql%2Cpython&page=2");
  });

  it("writes sort only when it is not relevance", () => {
    expect(stateToQuery({ ...base, sort: "date" })).toBe("sort=date");
  });
});

describe("withChange", () => {
  it("resets the page when a filter changes", () => {
    const state = withChange({ ...base, page: 3 }, { remote: "hybrid" });
    expect(state.page).toBe(1);
    expect(state.remote).toBe("hybrid");
  });

  it("keeps a page that is set on purpose", () => {
    expect(withChange(base, { page: 2 }).page).toBe(2);
  });

  it("removes a filter set to undefined", () => {
    expect(withChange({ ...base, remote: "remote" }, { remote: undefined }).remote).toBeUndefined();
  });
});

describe("apiQuery", () => {
  it("adds the page size", () => {
    expect(apiQuery({ ...base, q: "dbt" })).toBe(`q=dbt&pageSize=${pageSize}`);
    expect(pageSize).toBe(10);
  });
});

const anyChar = fc.oneof(fc.constant("\u0130"), fc.constant(" "), fc.string({ unit: "binary", minLength: 1, maxLength: 1 }));
const arbText = fc.string({ unit: anyChar, maxLength: 250 });

const arbState = fc.record({
  q: arbText,
  remote: fc.option(fc.constantFrom("onsite", "hybrid", "remote"), { nil: undefined }),
  seniority: fc.option(fc.constantFrom("intern", "junior", "mid", "senior", "staff", "lead"), { nil: undefined }),
  skills: fc.array(fc.string({ maxLength: 12 }), { maxLength: 14 }),
  salaryMin: fc.option(fc.integer({ min: -5, max: 20000000 }), { nil: undefined }),
  salaryMax: fc.option(fc.integer({ min: -5, max: 20000000 }), { nil: undefined }),
  postedWithin: fc.option(fc.integer({ min: -5, max: 500 }), { nil: undefined }),
  sort: fc.constantFrom("relevance", "date"),
  page: fc.integer({ min: -5, max: 500 }),
});

function queryFromRaw(raw: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    params.set(key, Array.isArray(value) ? value.join(",") : String(value));
  }
  return params.toString();
}

describe("properties", () => {
  it("readState never throws and its API query always passes the API parser", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 250 }), (search) => {
        const state = readState(search);
        const parsed = parseParams(new URLSearchParams(apiQuery(state)));
        expect(parsed.ok).toBe(true);
      }),
      { numRuns: 300 },
    );
  });

  it("any q up to 250 characters of full unicode gives a q the API accepts unchanged", () => {
    fc.assert(
      fc.property(arbText, (text) => {
        const state = readState(new URLSearchParams({ q: text }).toString());
        expect(state.q.length).toBeLessThanOrEqual(200);
        const apiQ = /^[\u200B-\u200D\u2060]*$/.test(state.q) ? "" : state.q;
        expect(parseParams(new URLSearchParams(apiQuery(state)))).toMatchObject({ ok: true, params: { q: apiQ } });
      }),
      { numRuns: 500 },
    );
  });

  it("builds an API query the API parser accepts from random field values", () => {
    fc.assert(
      fc.property(arbState, (raw) => {
        const state = readState(queryFromRaw(raw));
        expect(parseParams(new URLSearchParams(apiQuery(state))).ok).toBe(true);
      }),
      { numRuns: 300 },
    );
  });

  it("reading what was written gives the same state", () => {
    fc.assert(
      fc.property(arbState, (raw) => {
        const state = readState(queryFromRaw(raw));
        expect(readState(stateToQuery(state))).toEqual(state);
      }),
      { numRuns: 300 },
    );
  });
});

describe("readSalary", () => {
  it("reads two numbers", () => {
    expect(readSalary("50000", "90000")).toEqual({ ok: true, salaryMin: 50000, salaryMax: 90000 });
  });

  it("treats empty text as no limit", () => {
    expect(readSalary("", " ")).toEqual({ ok: true, salaryMin: undefined, salaryMax: undefined });
  });

  it("accepts equal numbers and the top of the range", () => {
    expect(readSalary("0", "0").ok).toBe(true);
    expect(readSalary("10000000", "10000000").ok).toBe(true);
  });

  it.each([
    ["abc", "", "Minimum salary must be a whole number from 0 to 10000000"],
    ["", "-5", "Maximum salary must be a whole number from 0 to 10000000"],
    ["1.5", "", "Minimum salary must be a whole number from 0 to 10000000"],
    ["", "10000001", "Maximum salary must be a whole number from 0 to 10000000"],
    ["90000", "50000", "Maximum salary must not be below minimum salary"],
  ])("rejects %j and %j", (min, max, message) => {
    expect(readSalary(min, max)).toEqual({ ok: false, message });
  });
});
