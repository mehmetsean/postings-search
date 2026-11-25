import { seniorities, type Posting } from "../posting";
import type { Profile, Seniority } from "./resume";

export const weights = { skills: 0.6, years: 0.25, seniority: 0.15 } as const;
const unknownFit = 0.5;

export type Match = {
  posting: Posting;
  score: number;
  matched: string[];
  missing: string[];
  years: string;
  seniority: string;
};

export function yearsFit(resume: number | null, wanted: number | null): number {
  if (resume === null || wanted === null) return unknownFit;
  if (resume >= wanted) return 1;
  return 1 - (wanted - resume) / wanted;
}

export function seniorityFit(resume: Seniority | null, wanted: Seniority | null): number {
  if (resume === null || wanted === null) return unknownFit;
  const gap = Math.abs(seniorities.indexOf(resume) - seniorities.indexOf(wanted));
  return 1 - gap / (seniorities.length - 1);
}

function plural(count: number): string {
  return count === 1 ? "1 year" : `${count} years`;
}

function yearsText(resume: number | null, wanted: number | null): string {
  if (wanted === null) return "The posting lists no years.";
  if (resume === null) return `Your resume lists no years, the posting asks for ${wanted}.`;
  const base = `You list ${plural(resume)}, the posting asks for ${wanted}`;
  return resume >= wanted ? `${base}: fits.` : `${base}: ${wanted - resume} short.`;
}

function seniorityText(resume: Seniority | null, wanted: Seniority): string {
  const base = `The posting is ${wanted} level`;
  return resume === null ? `${base}, your resume gives no level.` : `${base}, your resume reads ${resume}.`;
}

function scoreWith(known: Set<string>, profile: Profile, posting: Posting): Match {
  const wanted = posting.skills.map((skill) => skill.trim().toLowerCase());
  const matched = wanted.filter((skill) => known.has(skill));
  const missing = wanted.filter((skill) => !known.has(skill));
  const share = wanted.length === 0 ? 0 : matched.length / wanted.length;
  const score =
    weights.skills * share +
    weights.years * yearsFit(profile.years, posting.years_experience) +
    weights.seniority * seniorityFit(profile.seniority, posting.seniority);
  return {
    posting,
    score: Math.min(1, Math.max(0, score)),
    matched,
    missing,
    years: yearsText(profile.years, posting.years_experience),
    seniority: seniorityText(profile.seniority, posting.seniority),
  };
}

export function scorePosting(profile: Profile, posting: Posting): Match {
  return scoreWith(new Set(profile.skills), profile, posting);
}

function byIdOrder(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function rankMatches(profile: Profile, postings: Posting[], limit: number): Match[] {
  const known = new Set(profile.skills);
  const all = postings.map((posting) => scoreWith(known, profile, posting)).filter((match) => match.matched.length > 0);
  all.sort((a, b) => b.score - a.score || byIdOrder(a.posting.id, b.posting.id));
  return all.slice(0, Math.max(0, limit));
}

export type Scored = { id: string; score: number };

function sharedCount(known: Set<string>, posting: Posting): number {
  return posting.skills.filter((skill) => known.has(skill.trim().toLowerCase())).length;
}

export function overlapScores(profile: Profile, postings: Posting[]): Scored[] {
  const known = new Set(profile.skills);
  const all = postings.map((posting) => ({ id: posting.id, score: sharedCount(known, posting) }));
  return all.filter((item) => item.score > 0);
}

export function shareScores(profile: Profile, postings: Posting[]): Scored[] {
  const known = new Set(profile.skills);
  const all = postings.map((posting) => ({ id: posting.id, score: sharedCount(known, posting) / Math.max(1, posting.skills.length) }));
  return all.filter((item) => item.score > 0);
}
