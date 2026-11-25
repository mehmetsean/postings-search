import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadFixture } from "../../src/lib/fixture";
import type { Deps } from "../../src/lib/search/handler";
import type { Services } from "../../src/lib/search/services";
import { enabled, get, ids, loadFixtureInto, openServices, withClock } from "./setup";

const first = loadFixture()[0];
const extra = {
  ...(first as NonNullable<typeof first>),
  id: "mx-0001-mixed-case",
  title: "Mixed Case Analyst",
  skills: ["SQL", "Power BI"],
  description: "Handle <script>alert(1)</script> tickets with sql.",
};

describe.skipIf(!enabled)("mixed case skills and markup in a description", () => {
  let services: Services;
  let deps: Deps;

  beforeAll(async () => {
    services = openServices("postings-test-mixed");
    await loadFixtureInto(services, "postings-test-mixed", [extra]);
    await services.redis.flushdb();
    deps = withClock(services, "10.0.1.1");
  });

  afterAll(async () => {
    await services.es.indices.delete({ index: "postings-test-mixed", ignore_unavailable: true });
    await services.close();
  });

  it("keeps the mixed case in the stored document", async () => {
    const doc = await services.es.get<{ skills: string[] }>({ index: "postings-test-mixed", id: "mx-0001-mixed-case" });
    expect(doc._source?.skills).toEqual(["SQL", "Power BI"]);
  });

  it("finds it with a lowercase skill filter, next to the four lowercase postings", async () => {
    const found = await ids(deps, "skills=power%20bi");
    expect(found.sort()).toEqual(["fx-0001", "fx-0009", "fx-0012", "fx-0022", "mx-0001"]);
  });

  it("finds it when the filter is written in upper case too", async () => {
    expect(await ids(deps, "skills=POWER%20BI,sql&pageSize=10")).toHaveLength(5);
  });

  it("counts the lowercase skill value in the facet", async () => {
    const body = (await (await get(deps, "pageSize=1")).json()) as { facets: { skills: { value: string; count: number }[] } };
    expect(body.facets.skills.find((f) => f.value === "power bi")).toEqual({ value: "power bi", count: 5 });
    expect(body.facets.skills.some((f) => f.value === "Power BI")).toBe(false);
  });

  it("returns a script tag in a description as text segments", async () => {
    const body = (await (await get(deps, "q=tickets")).json()) as {
      total: number;
      hits: { id: string; highlights: { description: unknown[] } }[];
    };
    expect(body.total).toBe(1);
    expect(body.hits[0]?.highlights.description).toEqual([
      [
        { text: "Handle <script>alert(1)</script> ", mark: false },
        { text: "tickets", mark: true },
        { text: " with sql.", mark: false },
      ],
    ]);
  });
});
