import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { skillVocabulary } from "../generate/generate";
import { seniorities, type Posting } from "../posting";
import type { Profile } from "./resume";
import { overlapScores, rankMatches, shareScores, scorePosting, seniorityFit, weights, yearsFit } from "./score";

function posting(over: Partial<Posting> = {}): Posting {
  return {
    id: "post-0001",
    title: "Data Analyst",
    company: "Example Co",
    location: "Austin, TX",
    remote_policy: "remote",
    seniority: "mid",
    salary_min: null,
    salary_max: null,
    currency: "USD",
    skills: ["sql", "python", "dbt", "excel"],
    years_experience: 4,
    posted_date: "2026-11-01",
    source: "synthetic",
    url: "https://example.com/jobs/1",
    description: "Work with data.",
    ...over,
  };
}

const postingArb = fc.record({
  id: fc.stringMatching(/^[a-z0-9-]{8,12}$/),
  skills: fc.uniqueArray(fc.constantFrom(...skillVocabulary), { maxLength: 6 }),
  years_experience: fc.option(fc.integer({ min: 0, max: 40 }), { nil: null }),
  seniority: fc.constantFrom(...seniorities),
}).map((p) => posting(p));

const profileArb: fc.Arbitrary<Profile> = fc.record({
  skills: fc.uniqueArray(fc.constantFrom(...skillVocabulary), { maxLength: 8 }),
  years: fc.option(fc.integer({ min: 0, max: 40 }), { nil: null }),
  seniority: fc.option(fc.constantFrom(...seniorities), { nil: null }),
});

describe("weights", () => {
  it("add up to one", () => {
    expect(weights.skills + weights.years + weights.seniority).toBeCloseTo(1, 10);
  });
});

describe("yearsFit", () => {
  it.each([
    [5, 5, 1],
    [9, 5, 1],
    [0, 0, 1],
    [2, 4, 0.5],
    [0, 4, 0],
    [null, 4, 0.5],
    [4, null, 0.5],
    [null, null, 0.5],
  ])("resume %j and posting %j give %j", (resume, wanted, want) => {
    expect(yearsFit(resume, wanted)).toBe(want);
  });
});

describe("seniorityFit", () => {
  it.each([
    ["senior", "senior", 1],
    ["mid", "senior", 0.8],
    ["intern", "lead", 0],
    [null, "senior", 0.5],
    ["senior", null, 0.5],
  ] as const)("resume %j and posting %j give %j", (resume, wanted, want) => {
    expect(seniorityFit(resume, wanted)).toBeCloseTo(want, 10);
  });
});

describe("scorePosting", () => {
  it("gives the hand-derived score and reasons for one posting", () => {
    const profile: Profile = { skills: ["sql", "python", "tableau"], years: 2, seniority: "junior" };
    const result = scorePosting(profile, posting());
    expect(result.matched).toEqual(["sql", "python"]);
    expect(result.missing).toEqual(["dbt", "excel"]);
    expect(result.years).toBe("You list 2 years, the posting asks for 4: 2 short.");
    expect(result.seniority).toBe("The posting is mid level, your resume reads junior.");
    expect(result.score).toBeCloseTo(0.6 * 0.5 + 0.25 * 0.5 + 0.15 * 0.8, 10);
  });

  it("scores a full fit as 1", () => {
    const profile: Profile = { skills: ["sql", "python", "dbt", "excel"], years: 6, seniority: "mid" };
    const result = scorePosting(profile, posting());
    expect(result.score).toBe(1);
    expect(result.missing).toEqual([]);
  });

  it("scores no skill overlap with the other two parts only", () => {
    const profile: Profile = { skills: ["kafka"], years: 4, seniority: "mid" };
    expect(scorePosting(profile, posting()).score).toBeCloseTo(0.4, 10);
  });

  it("gives zero skill share for a posting with no skills", () => {
    const result = scorePosting({ skills: ["sql"], years: null, seniority: null }, posting({ skills: [] }));
    expect(result.matched).toEqual([]);
    expect(result.score).toBeCloseTo(0.5 * weights.years + 0.5 * weights.seniority, 10);
  });

  it("compares posting skills ignoring case and spaces", () => {
    const result = scorePosting({ skills: ["sql"], years: null, seniority: null }, posting({ skills: [" SQL ", "Power BI"] }));
    expect(result.matched).toEqual(["sql"]);
    expect(result.missing).toEqual(["power bi"]);
  });

  it("explains missing years on either side", () => {
    expect(scorePosting({ skills: [], years: null, seniority: null }, posting()).years).toBe("Your resume lists no years, the posting asks for 4.");
    expect(scorePosting({ skills: [], years: 3, seniority: null }, posting({ years_experience: null })).years).toBe("The posting lists no years.");
    expect(scorePosting({ skills: [], years: 6, seniority: null }, posting()).years).toBe("You list 6 years, the posting asks for 4: fits.");
    expect(scorePosting({ skills: [], years: 1, seniority: null }, posting({ years_experience: 2 })).years).toBe("You list 1 year, the posting asks for 2: 1 short.");
  });

  it("explains missing seniority", () => {
    expect(scorePosting({ skills: [], years: null, seniority: null }, posting()).seniority).toBe("The posting is mid level, your resume gives no level.");
    expect(scorePosting({ skills: [], years: null, seniority: "mid" }, posting()).seniority).toBe("The posting is mid level, your resume reads mid.");
  });

  it("keeps the score from 0 to 1, and reaches both ends", () => {
    fc.assert(
      fc.property(profileArb, postingArb, (profile, p) => {
        const score = scorePosting(profile, p).score;
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(1);
      }),
    );
    const worst = scorePosting({ skills: [], years: 0, seniority: "intern" }, posting({ years_experience: 10, seniority: "lead" }));
    expect(worst.score).toBe(0);
  });

  it("never lowers the score when a matching skill is added", () => {
    fc.assert(
      fc.property(profileArb, postingArb, fc.constantFrom(...skillVocabulary), (profile, p, extra) => {
        const more = { ...profile, skills: [...new Set([...profile.skills, extra])] };
        expect(scorePosting(more, p).score).toBeGreaterThanOrEqual(scorePosting(profile, p).score);
      }),
    );
  });

  it("raises the score when the added skill is one the posting lists and the resume lacked", () => {
    const profile: Profile = { skills: ["sql"], years: 4, seniority: "mid" };
    const more = { ...profile, skills: ["sql", "dbt"] };
    expect(scorePosting(more, posting()).score).toBeGreaterThan(scorePosting(profile, posting()).score);
  });

  it("has matched plus missing equal to the posting skills", () => {
    fc.assert(
      fc.property(profileArb, postingArb, (profile, p) => {
        const result = scorePosting(profile, p);
        expect([...result.matched, ...result.missing].sort()).toEqual([...p.skills].sort());
      }),
    );
  });
});

describe("rankMatches", () => {
  const profile: Profile = { skills: ["sql", "dbt"], years: 4, seniority: "mid" };

  it("orders by score, then by id, and drops postings with no shared skill", () => {
    const list = [
      posting({ id: "post-0003", skills: ["sql", "dbt"] }),
      posting({ id: "post-0002", skills: ["sql", "dbt"] }),
      posting({ id: "post-0001", skills: ["sql", "python"] }),
      posting({ id: "post-0004", skills: ["kafka"] }),
    ];
    const ids = rankMatches(profile, list, 10).map((m) => m.posting.id);
    expect(ids).toEqual(["post-0002", "post-0003", "post-0001"]);
  });

  it("keeps two postings that have the same id and the same score", () => {
    const list = [posting({ id: "post-0001" }), posting({ id: "post-0001" })];
    expect(rankMatches(profile, list, 10)).toHaveLength(2);
  });

  it("cuts the list at the limit", () => {
    const list = Array.from({ length: 5 }, (_, i) => posting({ id: `post-000${i}` }));
    expect(rankMatches(profile, list, 3)).toHaveLength(3);
    expect(rankMatches(profile, list, 0)).toEqual([]);
    expect(rankMatches(profile, list, -2)).toEqual([]);
  });

  it("returns nothing for no postings or a profile with no skills", () => {
    expect(rankMatches(profile, [], 10)).toEqual([]);
    expect(rankMatches({ skills: [], years: 3, seniority: null }, [posting()], 10)).toEqual([]);
    expect(rankMatches(profile, [posting({ skills: [] })], 10)).toEqual([]);
  });

  it("gives the same order for any input order, with no ties left", () => {
    fc.assert(
      fc.property(profileArb, fc.array(postingArb, { maxLength: 12 }), fc.nat(), (p, list, shift) => {
        const unique = [...new Map(list.map((item) => [item.id, item])).values()];
        const turned = [...unique.slice(shift % (unique.length + 1)), ...unique.slice(0, shift % (unique.length + 1))];
        const a = rankMatches(p, unique, 100).map((m) => m.posting.id);
        const b = rankMatches(p, turned.reverse(), 100).map((m) => m.posting.id);
        expect(b).toEqual(a);
      }),
    );
  });

  it("sorts scores from high to low", () => {
    fc.assert(
      fc.property(profileArb, fc.array(postingArb, { maxLength: 12 }), (p, list) => {
        const scores = rankMatches(p, list, 100).map((m) => m.score);
        expect(scores).toEqual([...scores].sort((a, b) => b - a));
      }),
    );
  });
});

describe("overlapScores and shareScores", () => {
  const list = [
    posting({ id: "post-0001", skills: ["sql"] }),
    posting({ id: "post-0002", skills: ["sql", "dbt", "python", "excel"] }),
    posting({ id: "post-0003", skills: ["kafka"] }),
    posting({ id: "post-0004", skills: [] }),
  ];
  const profile: Profile = { skills: ["sql", "dbt"], years: null, seniority: null };

  it("counts shared skills and leaves out postings with none", () => {
    expect(overlapScores(profile, list)).toEqual([
      { id: "post-0001", score: 1 },
      { id: "post-0002", score: 2 },
    ]);
  });

  it("divides the shared skills by the posting's skills", () => {
    expect(shareScores(profile, list)).toEqual([
      { id: "post-0001", score: 1 },
      { id: "post-0002", score: 0.5 },
    ]);
  });
});
