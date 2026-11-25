import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadFixture } from "../../src/lib/fixture";
import { fetchPosting } from "../../src/lib/search/byid";
import type { Services } from "../../src/lib/search/services";
import { enabled, loadFixtureInto, openServices } from "./setup";

describe.skipIf(!enabled)("get by id against Elasticsearch", () => {
  let services: Services;

  beforeAll(async () => {
    services = openServices("postings-test-byid");
    await loadFixtureInto(services, "postings-test-byid");
  });

  afterAll(async () => {
    await services.es.indices.delete({ index: "postings-test-byid", ignore_unavailable: true });
    await services.close();
  });

  it("returns every fixture posting by its id", async () => {
    const fixture = loadFixture();
    expect(fixture).toHaveLength(24);
    for (const posting of fixture) {
      expect(await fetchPosting(services.getDoc, posting.id)).toEqual(posting);
    }
  });

  it("returns null for an unknown id", async () => {
    expect(await fetchPosting(services.getDoc, "fx-9999-unknown")).toBeNull();
  });

  it("fails instead of giving null when the index does not exist", async () => {
    const missing = openServices("postings-test-byid-missing");
    await missing.es.indices.delete({ index: "postings-test-byid-missing", ignore_unavailable: true });
    await expect(fetchPosting(missing.getDoc, "fx-0001-ops-analyst")).rejects.toThrow("index_not_found_exception");
    await missing.close();
  });

  it("fails when Elasticsearch cannot be reached", async () => {
    const down = openServices("postings-test-byid", "redis://127.0.0.1:6379/1", "http://127.0.0.1:1");
    await expect(fetchPosting(down.getDoc, "fx-0001-ops-analyst")).rejects.toThrow();
    await down.close();
  });
});
