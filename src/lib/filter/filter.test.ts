import { beforeAll, describe, expect, it } from "vitest";
import { loadFixture } from "../fixture";
import type { Posting } from "../posting";
import { parseParams, type SearchParams } from "../search/params";
import { prepare, runFilter, type Doc } from "./filter";

const now = new Date("2026-11-16T12:00:00Z");
let docs: Doc[];

beforeAll(() => {
  docs = prepare(loadFixture());
});

function params(query: string): SearchParams {
  const parsed = parseParams(new URLSearchParams(query));
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.params;
}

function ids(query: string): string[] {
  const result = runFilter(docs, params(`${query}&pageSize=50`), now);
  return result.page.map((doc) => doc.posting.id.slice(0, 7));
}

function sorted(query: string): string[] {
  return ids(query).sort();
}

function total(query: string): number {
  return runFilter(docs, params(query), now).total;
}

describe("filters on the 24 fixture postings", () => {
  it("returns every posting with no filter, ordered by id", () => {
    const found = ids("");
    expect(found).toHaveLength(24);
    expect(found[0]).toBe("fx-0001");
    expect(found[23]).toBe("fx-0024");
  });

  it("filters by remote policy", () => {
    expect(sorted("remote=remote")).toEqual(["fx-0002", "fx-0006", "fx-0008", "fx-0010", "fx-0013", "fx-0020", "fx-0021", "fx-0022"]);
  });

  it("filters by seniority", () => {
    expect(sorted("seniority=lead")).toEqual(["fx-0005", "fx-0015"]);
  });

  it("needs every location word, in any order and case", () => {
    expect(sorted("location=columbus")).toEqual(["fx-0001", "fx-0009"]);
    expect(sorted("location=ME%20Portland")).toEqual(["fx-0007", "fx-0021"]);
    expect(sorted("location=us%20remote")).toEqual(["fx-0010"]);
    expect(total("location=!!")).toBe(0);
  });

  it("needs every listed skill, whatever the case", () => {
    expect(sorted("skills=sql,excel")).toEqual(["fx-0001", "fx-0003", "fx-0010", "fx-0012", "fx-0017", "fx-0019", "fx-0024"]);
    expect(sorted("skills=Power%20BI")).toEqual(["fx-0001", "fx-0009", "fx-0012", "fx-0022"]);
  });

  it("matches a salary range that overlaps, edges included, USD only", () => {
    expect(sorted("salaryMin=100000")).toEqual(["fx-0002", "fx-0005", "fx-0006", "fx-0008", "fx-0009", "fx-0011", "fx-0016", "fx-0017", "fx-0021", "fx-0022", "fx-0023"]);
    expect(sorted("salaryMin=84000&salaryMax=84000")).toEqual(["fx-0001", "fx-0019"]);
    expect(sorted("salaryMax=42000")).toEqual(["fx-0003"]);
    expect(sorted("salaryMin=230000")).toEqual(["fx-0008"]);
    expect(sorted("salaryMin=230001")).toEqual([]);
    expect(sorted("salaryMin=185000&salaryMax=185000")).toEqual(["fx-0005"]);
  });

  it("never matches a null salary or another currency in a salary filter", () => {
    const found = sorted("salaryMin=0");
    expect(found).not.toContain("fx-0010");
    expect(found).not.toContain("fx-0015");
    expect(found).not.toContain("fx-0012");
    expect(found).not.toContain("fx-0013");
    expect(found).not.toContain("fx-0018");
    expect(found).not.toContain("fx-0020");
    expect(found).not.toContain("fx-0024");
    expect(found).toHaveLength(17);
  });

  it("keeps postings on or after today minus the days, in UTC", () => {
    expect(sorted("postedWithin=30")).toHaveLength(16);
    expect(sorted("postedWithin=6")).toEqual(["fx-0021", "fx-0022", "fx-0023", "fx-0024"]);
    expect(sorted("postedWithin=5")).toEqual(["fx-0022", "fx-0023", "fx-0024"]);
  });

  it("uses the injected clock", () => {
    const later = new Date("2026-12-16T12:00:00Z");
    expect(runFilter(docs, params("postedWithin=7"), later).total).toBe(0);
  });
});

describe("q", () => {
  it("finds a word that sits in skills", () => {
    expect(sorted("q=dbt")).toEqual(["fx-0002", "fx-0013"]);
  });

  it("does not stem", () => {
    expect(total("q=engineers")).toBe(0);
    expect(sorted("q=engineer")).toEqual(["fx-0002", "fx-0006", "fx-0008", "fx-0013", "fx-0020", "fx-0021", "fx-0022"]);
  });

  it("needs every word in one field", () => {
    expect(sorted("q=power%20bi")).toEqual(["fx-0001", "fx-0009", "fx-0012", "fx-0022"]);
    expect(total("q=dbt%20reconciliation")).toBe(0);
  });

  it("matches nothing when q has no letters or digits", () => {
    expect(total("q=!!!")).toBe(0);
  });

  it("ranks a title hit before a description-only hit", () => {
    const found = ids("q=data");
    const descriptionOnly = found.indexOf("fx-0003");
    expect(descriptionOnly).toBeGreaterThan(0);
    for (const titleHit of ["fx-0002", "fx-0010", "fx-0012", "fx-0016", "fx-0018", "fx-0020", "fx-0024"]) {
      expect(found.indexOf(titleHit)).toBeGreaterThanOrEqual(0);
      expect(found.indexOf(titleHit)).toBeLessThan(descriptionOnly);
    }
  });
});

describe("sort and paging", () => {
  it("sorts newest first, ties by id", () => {
    expect(ids("sort=date").slice(0, 3)).toEqual(["fx-0024", "fx-0023", "fx-0022"]);
  });

  it("cuts pages from the sorted list", () => {
    const second = runFilter(docs, params("pageSize=5&page=2"), now);
    expect(second.total).toBe(24);
    expect(second.page.map((d) => d.posting.id.slice(0, 7))).toEqual(["fx-0006", "fx-0007", "fx-0008", "fx-0009", "fx-0010"]);
    expect(runFilter(docs, params("pageSize=5&page=6"), now).page).toEqual([]);
  });
});

describe("facets", () => {
  it("the remote facet ignores the remote filter but keeps the others", () => {
    const result = runFilter(docs, params("seniority=senior&remote=hybrid"), now);
    expect(result.total).toBe(2);
    expect(result.facets.remote).toEqual([
      { value: "remote", count: 3 },
      { value: "hybrid", count: 2 },
      { value: "onsite", count: 1 },
    ]);
  });

  it("the seniority facet ignores the seniority filter and breaks ties by value", () => {
    const result = runFilter(docs, params("remote=remote&seniority=staff"), now);
    expect(result.facets.seniority).toEqual([
      { value: "mid", count: 3 },
      { value: "senior", count: 3 },
      { value: "staff", count: 2 },
    ]);
  });

  it("the skills facet applies every filter", () => {
    const result = runFilter(docs, params("remote=remote"), now);
    expect(result.facets.skills.slice(0, 5)).toEqual([
      { value: "sql", count: 6 },
      { value: "python", count: 5 },
      { value: "data modeling", count: 2 },
      { value: "dbt", count: 2 },
      { value: "typescript", count: 2 },
    ]);
  });

  it("counts only postings that match q", () => {
    const result = runFilter(docs, params("q=dbt"), now);
    expect(result.facets.remote).toEqual([{ value: "remote", count: 2 }]);
    expect(result.facets.seniority).toEqual([
      { value: "mid", count: 1 },
      { value: "senior", count: 1 },
    ]);
  });

  it("lists at most 20 skills", () => {
    expect(runFilter(docs, params(""), now).facets.skills).toHaveLength(20);
  });
});

describe("edge cases with changed postings", () => {
  const first = loadFixture()[0] as Posting;

  function one(changes: Partial<Posting>): Doc[] {
    return prepare([{ ...first, ...changes }]);
  }

  function count(list: Doc[], query: string, at: Date = now): number {
    return runFilter(list, params(query), at).total;
  }

  it("never matches a salary filter when only one side of the salary is null", () => {
    const low = one({ salary_min: null, salary_max: 90000 });
    const high = one({ salary_min: 50000, salary_max: null });
    for (const query of ["salaryMin=1", "salaryMax=100000", "salaryMin=1&salaryMax=100000"]) {
      expect(count(low, query), query).toBe(0);
      expect(count(high, query), query).toBe(0);
    }
    expect(count(low, "pageSize=1")).toBe(1);
  });

  it("keeps a posting dated on the cutoff day at the start and the end of the day, and drops the day before", () => {
    const list = one({ posted_date: "2026-11-09" });
    expect(count(list, "postedWithin=7", new Date("2026-11-16T00:00:00Z"))).toBe(1);
    expect(count(list, "postedWithin=7", new Date("2026-11-16T23:59:59Z"))).toBe(1);
    expect(count(list, "postedWithin=6", new Date("2026-11-16T00:00:00Z"))).toBe(0);
    expect(count(list, "postedWithin=7", new Date("2026-11-17T00:00:00Z"))).toBe(0);
  });

  it("counts the same word once in a field and adds the counts of repeated words for the score", () => {
    const list = prepare([
      { ...first, id: "aaaa-0001", title: "Data Data", description: "x" },
      { ...first, id: "aaaa-0002", title: "Data", description: "x" },
    ]);
    const result = runFilter(list, params("q=data+data"), now);
    expect(result.page.map((d) => d.posting.id)).toEqual(["aaaa-0001", "aaaa-0002"]);
  });
});

describe("skills facet with a skills filter", () => {
  it("applies the filter, so the chosen skill shows the full result count", () => {
    const result = runFilter(docs, params("skills=sql"), now);
    expect(result.total).toBe(16);
    expect(result.facets.skills.slice(0, 4)).toEqual([
      { value: "sql", count: 16 },
      { value: "python", count: 8 },
      { value: "excel", count: 7 },
      { value: "power bi", count: 4 },
    ]);
  });
});
