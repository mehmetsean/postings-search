import { describe, expect, it } from "vitest";
import { generatePostings, skillVocabulary } from "../generate/generate";
import type { Posting } from "../posting";
import { evaluate, formatReport, makeResumes, ks } from "./eval";
import { parseResume } from "./resume";

const postings = generatePostings(300, 5);

describe("makeResumes", () => {
  it("gives the same resumes for the same seed and other resumes for another seed", () => {
    expect(makeResumes(postings, 20, 1)).toEqual(makeResumes(postings, 20, 1));
    expect(makeResumes(postings, 20, 1)).not.toEqual(makeResumes(postings, 20, 2));
  });

  it("labels every resume with a real posting id and keeps the count", () => {
    const resumes = makeResumes(postings, 50, 3);
    expect(resumes).toHaveLength(50);
    const ids = new Set(postings.map((p) => p.id));
    for (const resume of resumes) expect(ids.has(resume.target)).toBe(true);
  });

  it("keeps at least one skill of the target, adds noise skills and drops some", () => {
    const resumes = makeResumes(postings, 200, 4);
    const byId = new Map(postings.map((p) => [p.id, p]));
    let withNoise = 0;
    let withDrop = 0;
    for (const resume of resumes) {
      const target = byId.get(resume.target) as Posting;
      const found = parseResume(resume.text).skills;
      const kept = target.skills.filter((s) => found.includes(s));
      expect(kept.length).toBeGreaterThanOrEqual(1);
      if (found.some((s) => !target.skills.includes(s))) withNoise += 1;
      if (kept.length < target.skills.length) withDrop += 1;
      for (const skill of found) expect(skillVocabulary).toContain(skill);
    }
    expect(withNoise).toBeGreaterThan(100);
    expect(withDrop).toBeGreaterThan(20);
  });

  it("rejects bad counts", () => {
    expect(() => makeResumes(postings, 0, 1)).toThrow("count must be a whole number from 1 to 100000");
    expect(() => makeResumes([], 5, 1)).toThrow("postings must not be empty");
  });
});

describe("evaluate", () => {
  it("counts a hit by hand on three tiny postings", () => {
    const base = postings[0] as Posting;
    const list: Posting[] = [
      { ...base, id: "aaaa-0001", skills: ["sql"], years_experience: 1, seniority: "junior" },
      { ...base, id: "aaaa-0002", skills: ["sql", "dbt"], years_experience: 1, seniority: "junior" },
      { ...base, id: "aaaa-0003", skills: ["kafka"], years_experience: 1, seniority: "junior" },
    ];
    const resumes = [
      { text: "sql and dbt", target: "aaaa-0002" },
      { text: "sql", target: "aaaa-0003" },
    ];
    const result = evaluate(list, resumes);
    expect(result.resumes).toBe(2);
    expect(result.matcher).toEqual({ 1: 0, 5: 1, 10: 1 });
    expect(result.baseline).toEqual({ 1: 1, 5: 1, 10: 1 });
  });

  it("returns counts that grow with k and stay within the number of resumes", () => {
    const result = evaluate(postings, makeResumes(postings, 100, 9));
    for (const row of [result.matcher, result.baseline]) {
      expect(row[1]).toBeLessThanOrEqual(row[5]);
      expect(row[5]).toBeLessThanOrEqual(row[10]);
      expect(row[10]).toBeLessThanOrEqual(100);
    }
    expect(result.matcher[10]).toBeGreaterThan(0);
  });

  it("rejects an empty list of resumes", () => {
    expect(() => evaluate(postings, [])).toThrow("resumes must not be empty");
  });
});

describe("formatReport", () => {
  it("prints the rates with three decimals and the random order row k / n", () => {
    const text = formatReport({ resumes: 4, postings: 100, matcher: { 1: 1, 5: 2, 10: 3 }, baseline: { 1: 0, 5: 1, 10: 4 } }, { date: "2026-01-02", seed: 7 });
    expect(text).toContain("date: 2026-01-02");
    expect(text).toContain("command: npm run match-eval");
    expect(text).toMatch(/^matcher\s+0\.250\s+0\.500\s+0\.750$/m);
    expect(text).toMatch(/^overlap only\s+0\.000\s+0\.250\s+1\.000$/m);
    expect(text).toMatch(/^random order\s+0\.010\s+0\.050\s+0\.100$/m);
    expect(ks).toEqual([1, 5, 10]);
  });
});
