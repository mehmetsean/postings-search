import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { readState, stateToQuery } from "../ui/state";
import { canonicalQuery, freeSlot, freeSlots, limits, readEntitlement, readSavedPosting, readSavedSearch, slotIds, toSavedPosting, toSavedSearch } from "./model";

describe("toSavedPosting", () => {
  const good = { id: "fx-0009-bi-dev", title: " BI Developer ", company: "Northwind" };

  it("keeps the id and trims the text", () => {
    expect(toSavedPosting(good)).toEqual({ ok: true, value: { postingId: "fx-0009-bi-dev", title: "BI Developer", company: "Northwind" } });
  });

  it("rejects an id that is not a posting id", () => {
    for (const id of ["short", "UPPER-CASE-ID", "has space id", "x".repeat(65)]) {
      expect(toSavedPosting({ ...good, id })).toEqual({ ok: false, message: "This posting cannot be saved" });
    }
  });

  it("rejects text that looks empty or has control characters", () => {
    expect(toSavedPosting({ ...good, title: "\u200B" }).ok).toBe(false);
    expect(toSavedPosting({ ...good, company: "a\u0000b" }).ok).toBe(false);
    expect(toSavedPosting({ ...good, title: "a\tb" }).ok).toBe(false);
  });

  it("rejects empty and oversize text", () => {
    expect(toSavedPosting({ ...good, title: "  " }).ok).toBe(false);
    expect(toSavedPosting({ ...good, company: "" }).ok).toBe(false);
    expect(toSavedPosting({ ...good, title: "x".repeat(limits.title + 1) }).ok).toBe(false);
    expect(toSavedPosting({ ...good, company: "x".repeat(limits.company + 1) }).ok).toBe(false);
    expect(toSavedPosting({ ...good, title: "x".repeat(limits.title), company: "y".repeat(limits.company) }).ok).toBe(true);
  });
});

describe("freeSlots", () => {
  it("lists every unused slot in order", () => {
    expect(freeSlots(["s2", "s20"]).slice(0, 3)).toEqual(["s1", "s3", "s4"]);
    expect(freeSlots(["s2", "s20"])).toHaveLength(18);
    expect(freeSlots(slotIds)).toEqual([]);
  });
});

describe("freeSlot and slotIds", () => {
  it("lists exactly the slots s1 to s20", () => {
    expect(slotIds).toHaveLength(20);
    expect(slotIds[0]).toBe("s1");
    expect(slotIds[19]).toBe("s20");
  });

  it("returns the first unused slot", () => {
    expect(freeSlot([])).toBe("s1");
    expect(freeSlot(["s1", "s2", "s4"])).toBe("s3");
    expect(freeSlot(["other"])).toBe("s1");
  });

  it("returns null when all 20 are used", () => {
    expect(freeSlot(slotIds)).toBeNull();
    expect(freeSlot(slotIds.slice(1))).toBe("s1");
  });
});

describe("canonicalQuery", () => {
  it("sorts and cleans the query and drops the page", () => {
    expect(canonicalQuery("page=3&skills=SQL,dbt&q=%20DBT%20")).toBe("q=dbt&skills=dbt%2Csql");
  });

  it("drops values the search page would drop", () => {
    expect(canonicalQuery("remote=moon&salaryMin=abc&x=1")).toBe("");
  });

  it("keeps a sort and a salary range", () => {
    expect(canonicalQuery("sort=date&salaryMin=50000&salaryMax=90000")).toBe("salaryMin=50000&salaryMax=90000&sort=date");
  });

  it("is stable and never longer than the rules allow", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 250 }), fc.array(fc.string({ unit: "binary", maxLength: 45 }), { maxLength: 14 }), (q, skills) => {
        const search = new URLSearchParams({ q, skills: skills.join(",") }).toString();
        const once = canonicalQuery(search);
        expect(canonicalQuery(once)).toBe(once);
        expect(once.length).toBeLessThanOrEqual(limits.query);
        expect(stateToQuery(readState(once))).toBe(once);
      }),
      { numRuns: 300 },
    );
  });

  it("stays within the limit for the longest possible search", () => {
    const search = new URLSearchParams({ q: "€".repeat(200), skills: Array.from({ length: 10 }, (_, i) => String(i).repeat(1) + "€".repeat(39)).join(",") }).toString();
    expect(canonicalQuery(search).length).toBeLessThanOrEqual(limits.query);
    expect(canonicalQuery(search).length).toBeGreaterThan(4000);
  });
});

describe("toSavedSearch", () => {
  it("builds the document with the first free slot", () => {
    expect(toSavedSearch(" Remote dbt ", "q=DBT&remote=remote&page=2", ["s1"])).toEqual({
      ok: true,
      value: { id: "s2", name: "Remote dbt", query: "q=dbt&remote=remote" },
    });
  });

  it("allows an empty search", () => {
    expect(toSavedSearch("Everything", "", [])).toEqual({ ok: true, value: { id: "s1", name: "Everything", query: "" } });
  });

  it("rejects an empty or long name", () => {
    expect(toSavedSearch("   ", "q=a", [])).toEqual({ ok: false, message: "Give the search a name" });
    expect(toSavedSearch("x".repeat(limits.name + 1), "q=a", [])).toEqual({ ok: false, message: "The name can have at most 60 characters" });
    expect(toSavedSearch("x".repeat(limits.name), "q=a", []).ok).toBe(true);
  });

  it("rejects a name that looks empty or has control characters", () => {
    for (const bad of ["\u200B\u200D", "a\u0000b", "a\nb", "\u202E"]) {
      expect(toSavedSearch(bad, "q=a", [])).toEqual({ ok: false, message: "Give the search a name" });
    }
    expect(toSavedSearch("caf\u00e9 \u{1F600}", "q=a", []).ok).toBe(true);
  });

  it("rejects a 21st search", () => {
    expect(toSavedSearch("n", "q=a", slotIds)).toEqual({ ok: false, message: "You can save 20 searches. Remove one first." });
  });
});

describe("reading documents", () => {
  it("reads a saved posting and ignores the time field", () => {
    expect(readSavedPosting({ postingId: "fx-0009-bi-dev", title: "t", company: "c", savedAt: 1 })).toEqual({ postingId: "fx-0009-bi-dev", title: "t", company: "c" });
  });

  it("returns null for an id that is not a posting id or text that is blank or has control characters", () => {
    const ok = { postingId: "fx-0009-bi-dev", title: "t", company: "c" };
    expect(readSavedPosting(ok)).not.toBeNull();
    for (const bad of [{ postingId: "UPPER-CASE-ID" }, { postingId: "short" }, { title: "   " }, { title: "\u200B" }, { company: "a\u0000b" }, { title: "x".repeat(201) }, { company: "x".repeat(121) }]) {
      expect(readSavedPosting({ ...ok, ...bad })).toBeNull();
    }
  });

  it("returns null for a wrong shape", () => {
    expect(readSavedPosting({ title: "t" })).toBeNull();
    expect(readSavedPosting(null)).toBeNull();
    expect(readSavedPosting("x")).toBeNull();
    expect(readSavedPosting({ postingId: 1, title: "t", company: "c" })).toBeNull();
  });

  it("reads a saved search with its id", () => {
    expect(readSavedSearch("s3", { name: "n", query: "q=a", savedAt: 1 })).toEqual({ id: "s3", name: "n", query: "q=a" });
  });

  it("cleans the stored query the way the search page reads it", () => {
    expect(readSavedSearch("s1", { name: "n", query: "remote=moon&page=4&q=%20DBT&evil=1" })).toEqual({ id: "s1", name: "n", query: "q=dbt" });
  });

  it("returns null for a wrong shape or an id that is not a slot", () => {
    expect(readSavedSearch("s3", { name: "n" })).toBeNull();
    expect(readSavedSearch("s21", { name: "n", query: "" })).toBeNull();
    expect(readSavedSearch("s3", undefined)).toBeNull();
  });

  it("returns null for a name that is blank, too long or has control characters", () => {
    expect(readSavedSearch("s1", { name: "n", query: "" })).not.toBeNull();
    for (const name of ["", "   ", "\u00A0\u3000", "\u200B", "a\u0000b", "x".repeat(61)]) {
      expect(readSavedSearch("s1", { name, query: "" })).toBeNull();
    }
  });
});

describe("readEntitlement", () => {
  it("is true only for active true", () => {
    expect(readEntitlement({ active: true, updatedAt: 1 })).toBe(true);
    for (const value of [{ active: false }, { active: "true" }, { active: 1 }, {}, null, undefined, "active", 7, []]) {
      expect(readEntitlement(value)).toBe(false);
    }
  });
});
