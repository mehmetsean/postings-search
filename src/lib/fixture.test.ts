import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadFixture } from "./fixture";

const dir = mkdtempSync(path.join(os.tmpdir(), "fixture-test-"));

function temp(name: string, content: string | Uint8Array): string {
  const file = path.join(dir, name);
  writeFileSync(file, content);
  return file;
}

describe("loadFixture", () => {
  const postings = loadFixture();

  it("has 24 postings with unique ids", () => {
    expect(postings).toHaveLength(24);
    expect(new Set(postings.map((p) => p.id)).size).toBe(24);
  });

  it("starts with the expected first title", () => {
    expect(postings[0]?.title).toBe("Operations Analyst");
  });

  it("has the null salaries and lead postings counted by hand", () => {
    const nullSalary = postings.filter((p) => p.salary_min === null).map((p) => p.id);
    expect(nullSalary).toEqual(["fx-0010-data-analyst", "fx-0015-project-lead", "fx-0018-data-intern"]);
    const lead = postings.filter((p) => p.seniority === "lead").map((p) => p.id);
    expect(lead).toEqual(["fx-0005-analytics-lead", "fx-0015-project-lead"]);
  });

  it("uses only the synthetic source", () => {
    expect(postings.every((p) => p.source === "synthetic")).toBe(true);
  });

  it("uses only made up hosts in urls", () => {
    expect(postings.length).toBeGreaterThan(0);
    for (const posting of postings) {
      const host = new URL(posting.url).hostname;
      expect(host === "example.com" || host.endsWith(".example")).toBe(true);
    }
  });

  it("reads another file when a path is given", () => {
    const one = temp("one.json", "[" + JSON.stringify(postings[0]) + "]");
    expect(loadFixture(one)).toHaveLength(1);
  });

  it("fails cleanly on a missing file", () => {
    expect(() => loadFixture(path.join(dir, "missing.json"))).toThrow(
      new Error("Fixture file cannot be read"),
    );
  });

  it("fails cleanly on non UTF-8 bytes", () => {
    const file = temp("bytes.json", new Uint8Array([0x5b, 0xff, 0xfe, 0x5d]));
    expect(() => loadFixture(file)).toThrow(new Error("Fixture file cannot be read"));
  });

  it("fails cleanly on bad JSON", () => {
    expect(() => loadFixture(temp("bad.json", "[{"))).toThrow(new Error("Fixture is not valid JSON"));
  });

  it("passes on the posting error for a bad shape", () => {
    expect(() => loadFixture(temp("empty.json", "[]"))).toThrow(new Error("Postings array is empty"));
  });
});
