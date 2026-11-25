import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadFixture } from "../fixture";
import { fetchPosting, isMissingDoc, isValidId } from "./byid";

const first = loadFixture()[0]!;

describe("isValidId", () => {
  it.each(["fx-0001-ops-analyst", "abcdefgh", "a".repeat(64)])("accepts %s", (id) => {
    expect(isValidId(id)).toBe(true);
  });

  it.each(["", "short", "a".repeat(65), "UPPERCASE-ID", "has space1", "../etc/passwd", "a/b-12345", "id%2F1234567", "fx-0001\n"])(
    "rejects %j",
    (id) => {
      expect(isValidId(id)).toBe(false);
    },
  );
});

describe("fetchPosting", () => {
  it("returns the posting for a known id", async () => {
    const posting = await fetchPosting(async (id) => (id === first.id ? first : null), first.id);
    expect(posting).toEqual(first);
  });

  it("returns null for an unknown id", async () => {
    expect(await fetchPosting(async () => null, "fx-9999-nothing")).toBeNull();
  });

  it("does not ask the store for an invalid id", async () => {
    let calls = 0;
    const get = async () => {
      calls += 1;
      return first;
    };
    expect(await fetchPosting(get, "../secret")).toBeNull();
    expect(calls).toBe(0);
  });

  it("throws when the stored document has a wrong shape", async () => {
    await expect(fetchPosting(async () => ({ id: first.id }), first.id)).rejects.toThrow(
      `Posting ${first.id}, field title: Invalid input: expected string, received undefined`,
    );
  });

  it("passes the error on when the store fails", async () => {
    const get = async () => {
      throw new Error("store down");
    };
    await expect(fetchPosting(get, first.id)).rejects.toThrow("store down");
  });

  it("never asks the store for an id that fails the pattern", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ maxLength: 80 }), async (id) => {
        let asked = false;
        await fetchPosting(async () => {
          asked = true;
          return null;
        }, id);
        expect(asked).toBe(isValidId(id));
      }),
      { numRuns: 200 },
    );
  });
});

describe("isMissingDoc", () => {
  it("is true for a 404 that says the document was not found", () => {
    expect(isMissingDoc({ statusCode: 404, meta: { body: { _index: "postings", _id: "fx-9999-none", found: false } } })).toBe(true);
  });

  it("is false for a missing index", () => {
    const body = { error: { type: "index_not_found_exception", reason: "no such index [postings]" }, status: 404 };
    expect(isMissingDoc({ statusCode: 404, meta: { body } })).toBe(false);
  });

  it.each([null, undefined, "text", new Error("down"), { statusCode: 404 }, { meta: { body: null } }, { meta: { body: { found: "false" } } }])(
    "is false for %j",
    (error) => {
      expect(isMissingDoc(error)).toBe(false);
    },
  );
});
