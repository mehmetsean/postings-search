import { describe, expect, it } from "vitest";
import { loadFixture } from "../fixture";
import { parseParams } from "../search/params";
import { parseSearchResponse } from "../ui/response";
import { prepare } from "./filter";
import { searchDocs } from "./respond";

const docs = prepare(loadFixture());
const now = new Date("2026-11-16T12:00:00Z");

function ask(query: string) {
  const parsed = parseParams(new URLSearchParams(query));
  if (!parsed.ok) throw new Error(parsed.message);
  return searchDocs(docs, parsed.params, now);
}

describe("searchDocs", () => {
  it("gives an answer that the search page accepts", () => {
    const body = ask("q=dbt&remote=remote&pageSize=2");
    expect(parseSearchResponse(body)).not.toBeNull();
    expect(body.total).toBe(2);
    expect(body.page).toBe(1);
    expect(body.pageSize).toBe(2);
    expect(body.cached).toBe(false);
    expect(body.hits.map((h) => String(h.id).slice(0, 7)).sort()).toEqual(["fx-0002", "fx-0013"]);
  });

  it("maps a posting to the camelCase hit shape, with a null salary kept null", () => {
    const body = ask("q=analyst&location=remote&pageSize=5");
    expect(body.hits).toHaveLength(1);
    expect(body.hits[0]).toMatchObject({
      id: "fx-0010-data-analyst",
      remote: "remote",
      seniority: "mid",
      salaryMin: null,
      salaryMax: null,
      currency: "USD",
      postedDate: "2026-10-20",
      highlights: { title: [[{ text: "Data ", mark: false }, { text: "Analyst", mark: true }]] },
    });
  });

  it("marks matches in the title and the description as segments", () => {
    const body = ask("q=data&pageSize=50");
    const three = body.hits.find((h) => String(h.id).startsWith("fx-0003")) as { highlights: { title: unknown[]; description: { text: string; mark: boolean }[][] } };
    expect(three.highlights.title).toEqual([]);
    expect(three.highlights.description[0]?.filter((s) => s.mark).map((s) => s.text)).toEqual(["data"]);
  });

  it("has no highlights without q", () => {
    const body = ask("pageSize=1");
    expect(body.hits[0]).toMatchObject({ highlights: { title: [], description: [] } });
  });

  it("copies the facets", () => {
    expect(ask("q=dbt").facets.remote).toEqual([{ value: "remote", count: 2 }]);
  });
});
