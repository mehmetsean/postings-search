import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { skillVocabulary } from "../generate/generate";
import { checkLength, findSeniority, findSkills, findYears, maxResumeChars, parseResume, wordPattern } from "./resume";

describe("findSkills", () => {
  it("matches ignoring case and returns sorted skills", () => {
    expect(findSkills("I use SQL, Python and Excel daily")).toEqual(["excel", "python", "sql"]);
  });

  it("matches a skill with two words, also across a line break or extra spaces", () => {
    expect(findSkills("Built Power BI reports")).toEqual(["power bi"]);
    expect(findSkills("power\n  bi")).toEqual(["power bi"]);
    expect(findSkills("data   modeling")).toEqual(["data modeling"]);
  });

  it("respects word boundaries", () => {
    expect(findSkills("postgresql and sqlite and scikit")).toEqual([]);
    expect(findSkills("reactive programming, cisco, leaner")).toEqual([]);
    expect(findSkills("sql/python, (excel)")).toEqual(["excel", "python", "sql"]);
    expect(findSkills("ci/cd")).toEqual(["ci"]);
  });

  it("does not match a word that only starts or ends a longer word with an underscore or digit", () => {
    expect(findSkills("sql_server sql2019 my_python")).toEqual([]);
  });

  it("finds a skill once even when it repeats", () => {
    expect(findSkills("sql sql SQL")).toEqual(["sql"]);
  });

  it("returns nothing for empty and unknown text", () => {
    expect(findSkills("")).toEqual([]);
    expect(findSkills("   \n ")).toEqual([]);
    expect(findSkills("I like cooking")).toEqual([]);
  });

  it("finds every word of the vocabulary written alone, in any case", () => {
    expect(skillVocabulary.length).toBeGreaterThan(20);
    for (const skill of skillVocabulary) {
      expect(findSkills(skill)).toEqual([skill]);
      expect(findSkills(skill.toUpperCase())).toEqual([skill]);
    }
  });

  it("never throws and always returns known skills in order", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 300 }), (text) => {
        const found = findSkills(text);
        expect(found).toEqual([...found].sort());
        for (const skill of found) expect(skillVocabulary).toContain(skill);
      }),
    );
  });

  it("finds every skill that is placed between spaces", () => {
    fc.assert(
      fc.property(fc.subarray(skillVocabulary), fc.string({ maxLength: 20 }), (skills, noise) => {
        const text = skills.map((skill) => `${noise.replace(/[\p{L}\p{N}_]/gu, "")} ${skill} `).join("");
        expect(findSkills(text)).toEqual([...skills].sort());
      }),
    );
  });
});

describe("wordPattern", () => {
  it("matches a name with symbols as a whole word", () => {
    const cpp = wordPattern(["c++"]);
    expect(cpp.test("I write C++.")).toBe(true);
    expect(cpp.test("c++, rust")).toBe(true);
    expect(cpp.test("abc++")).toBe(false);
    expect(cpp.test("c+++")).toBe(true);
    const node = wordPattern(["node.js"]);
    expect(node.test("Node.JS and sql")).toBe(true);
    expect(node.test("nodexjs")).toBe(false);
    expect(node.test("mynode.js")).toBe(false);
  });
});

describe("known limits of the skill match", () => {
  it("does not match a hyphen or a joined form", () => {
    expect(findSkills("power-bi")).toEqual([]);
    expect(findSkills("powerbi")).toEqual([]);
    expect(findSkills("data-modeling")).toEqual([]);
  });

  it("matches sql inside T-SQL, because the hyphen ends the word", () => {
    expect(findSkills("T-SQL")).toEqual(["sql"]);
  });

  it("matches skill words used as plain words in prose", () => {
    expect(findSkills("I lean on my team and send reporting to the manager")).toEqual(["lean", "reporting"]);
    expect(findSkills("the ci server")).toEqual(["ci"]);
  });
});

describe("findYears", () => {
  it.each([
    ["5 years of experience", 5],
    ["5+ years", 5],
    ["7 yrs in finance", 7],
    ["10-year career", 10],
    ["1 year", 1],
    ["0 years", 0],
    ["2.5 years", 2],
    ["25 years old", 25],
    ["2 years at one firm and 6 years at another", 6],
    ["Years of experience: 4", null],
    ["no numbers here", null],
    ["", null],
  ])("reads %j as %j", (text, want) => {
    expect(findYears(text)).toBe(want);
  });

  it("reads a range as its last number, a spelled out number as nothing, and takes the largest mention", () => {
    expect(findYears("5-7 years")).toBe(7);
    expect(findYears("five years")).toBeNull();
    expect(findYears("I started 10 years ago and have 3 years in finance")).toBe(10);
    expect(findYears("3.9 years")).toBe(3);
  });

  it("ignores a number above 40 and a year written as 1999", () => {
    expect(findYears("41 years")).toBeNull();
    expect(findYears("since 1999 years")).toBeNull();
    expect(findYears("40 years")).toBe(40);
  });

  it("does not read a word that only starts with year", () => {
    expect(findYears("5 yearly reviews")).toBeNull();
  });

  it("returns null or a whole number from 0 to 40", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 200 }), (text) => {
        const years = findYears(text);
        if (years !== null) {
          expect(Number.isInteger(years)).toBe(true);
          expect(years).toBeGreaterThanOrEqual(0);
          expect(years).toBeLessThanOrEqual(40);
        }
      }),
    );
  });
});

describe("findSeniority", () => {
  it.each([
    ["Senior data analyst", "senior"],
    ["junior developer", "junior"],
    ["Summer internship", "intern"],
    ["Mid-level engineer", "mid"],
    ["mid level engineer", "mid"],
    ["Staff engineer", "staff"],
    ["Team lead", "lead"],
    ["Sr. analyst", "senior"],
    ["Jr analyst", "junior"],
    ["analyst", null],
    ["", null],
  ])("reads %j as %j", (text, want) => {
    expect(findSeniority(text)).toBe(want);
  });

  it("reads lead and staff as levels even when they are verbs or nouns, and the highest word wins", () => {
    expect(findSeniority("I lead a small team")).toBe("lead");
    expect(findSeniority("I managed staff schedules")).toBe("staff");
    expect(findSeniority("junior analyst who will lead no one")).toBe("lead");
    expect(findSeniority("lead generation, junior analyst")).toBe("lead");
    expect(findSeniority("led a team")).toBeNull();
  });

  it("takes the highest level when several appear", () => {
    expect(findSeniority("intern in 2019, junior in 2020, senior since 2023")).toBe("senior");
  });

  it("does not match inside a longer word", () => {
    expect(findSeniority("leader, leads, internal, seniority")).toBeNull();
  });
});

describe("parseResume", () => {
  it("returns skills, years and seniority together", () => {
    const text = "Senior analyst, 8 years of experience. Skills: SQL, Power BI, dbt.";
    expect(parseResume(text)).toEqual({ skills: ["dbt", "power bi", "sql"], years: 8, seniority: "senior" });
  });

  it("returns an empty profile for empty text", () => {
    expect(parseResume("")).toEqual({ skills: [], years: null, seniority: null });
  });

  it("handles text at the length limit", () => {
    const text = `sql ${"x".repeat(maxResumeChars - 4)}`;
    expect(text.length).toBe(maxResumeChars);
    expect(parseResume(text).skills).toEqual(["sql"]);
  });
});

describe("parseResume length", () => {
  it("throws the same message as checkLength when the text is over the limit", () => {
    const text = "sql ".padEnd(maxResumeChars + 1, "x");
    expect(() => parseResume(text)).toThrow("The resume text is too long: 20,000 characters at most, and this one has 20,001.");
  });
});

describe("checkLength", () => {
  it("accepts the limit and rejects one more character", () => {
    expect(checkLength("a".repeat(maxResumeChars))).toBeNull();
    expect(checkLength("a".repeat(maxResumeChars + 1))).toBe("The resume text is too long: 20,000 characters at most, and this one has 20,001.");
  });

  it("accepts empty text", () => {
    expect(checkLength("")).toBeNull();
  });
});
