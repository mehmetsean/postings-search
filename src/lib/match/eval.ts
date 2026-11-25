import { makeRandom, skillVocabulary, type Random } from "../generate/generate";
import type { Posting } from "../posting";
import { parseResume } from "./resume";
import { overlapScores, rankMatches, shareScores, type Scored } from "./score";

export const ks = [1, 5, 10] as const;
export type K = (typeof ks)[number];
export type Hits = Record<K, number>;
export const numberWords = ["zero", "one", "two", "three", "four"];
export const keepChance = 0.75;
export const noiseMin = 1;
export const noiseMax = 3;
export type LabeledResume = { text: string; target: string };
export type EvalResult = { resumes: number; postings: number; matcher: Hits; shareOnly: Hits; overlap: Hits; tied: number };

const maxResumes = 100000;
const yearsChance = 0.7;
const levelChance = 0.5;

function shuffle<T>(random: Random, list: T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = random.int(i + 1);
    [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
  }
  return copy;
}

function keepSome(random: Random, skills: string[]): string[] {
  const kept = skills.filter(() => random.chance(keepChance));
  return kept.length > 0 ? kept : [random.pick(skills)];
}

function noiseSkills(random: Random, own: string[]): string[] {
  const others = skillVocabulary.filter((skill) => !own.includes(skill));
  return shuffle(random, others).slice(0, noiseMin + random.int(noiseMax - noiseMin + 1));
}

function styled(random: Random, skill: string): string {
  const style = random.int(3);
  if (style === 1) return skill.toUpperCase();
  if (style === 2) return skill.replace(/(^|\s)(\p{L})/gu, (_all, space: string, letter: string) => space + letter.toUpperCase());
  return skill;
}

function resumeFor(random: Random, posting: Posting): string {
  const skills = shuffle(random, [...keepSome(random, posting.skills), ...noiseSkills(random, posting.skills)]);
  const parts: string[] = [];
  if (random.chance(levelChance)) parts.push(`${posting.seniority} professional.`);
  if (random.chance(yearsChance)) {
    const years = Math.max(0, (posting.years_experience ?? 0) + random.int(3) - 1);
    parts.push(`${years} years of experience.`);
  }
  parts.push(`Skills: ${skills.map((skill) => styled(random, skill)).join(", ")}.`);
  return parts.join(" ");
}

export function makeResumes(postings: Posting[], count: number, seed: number): LabeledResume[] {
  if (postings.length === 0) throw new Error("postings must not be empty");
  if (!Number.isInteger(count) || count < 1 || count > maxResumes) throw new Error(`count must be a whole number from 1 to ${maxResumes}`);
  const random = makeRandom(seed);
  return Array.from({ length: count }, () => {
    const target = random.pick(postings);
    return { text: resumeFor(random, target), target: target.id };
  });
}

function emptyHits(): Hits {
  return { 1: 0, 5: 0, 10: 0 };
}

export function expectedHit(scored: Scored[], target: string, k: number): number {
  const mine = scored.find((item) => item.id === target);
  if (mine === undefined) return 0;
  const above = scored.filter((item) => item.score > mine.score).length;
  const tied = scored.filter((item) => item.score === mine.score).length;
  if (above >= k) return 0;
  return Math.min(tied, k - above) / tied;
}

function add(hits: Hits, scored: Scored[], target: string): void {
  for (const k of ks) hits[k] += expectedHit(scored, target, k);
}

export function evaluate(postings: Posting[], resumes: LabeledResume[]): EvalResult {
  if (resumes.length === 0) throw new Error("resumes must not be empty");
  const result: EvalResult = { resumes: resumes.length, postings: postings.length, matcher: emptyHits(), shareOnly: emptyHits(), overlap: emptyHits(), tied: 0 };
  for (const resume of resumes) {
    const profile = parseResume(resume.text);
    const matcher = rankMatches(profile, postings, postings.length).map((m) => ({ id: m.posting.id, score: m.score }));
    add(result.matcher, matcher, resume.target);
    add(result.shareOnly, shareScores(profile, postings), resume.target);
    add(result.overlap, overlapScores(profile, postings), resume.target);
    const mine = matcher.find((item) => item.id === resume.target);
    if (mine !== undefined && matcher.filter((item) => item.score === mine.score).length > 1) result.tied += 1;
  }
  return result;
}

function row(name: string, rates: (k: K) => number): string {
  return `${name.padEnd(14)}${ks.map((k) => rates(k).toFixed(3).padStart(8)).join("")}`;
}

export function formatReport(result: EvalResult, meta: { date: string; seed: number }): string {
  const lines = [
    "postings-search match eval",
    `date: ${meta.date}`,
    "command: npm run match-eval",
    `postings: ${result.postings} synthetic postings, data/demo/postings.json`,
    `resumes: ${result.resumes} synthetic resumes, seed ${meta.seed}, each built from one posting`,
    "",
    `${"method".padEnd(14)}${ks.map((k) => `hit@${k}`.padStart(8)).join("")}`,
    row("matcher", (k) => result.matcher[k] / result.resumes),
    row("share only", (k) => result.shareOnly[k] / result.resumes),
    row("overlap only", (k) => result.overlap[k] / result.resumes),
    row("random order", (k) => k / result.postings),
    "",
    `ties: the source posting shares its matcher score with at least one other posting for ${result.tied} of ${result.resumes} resumes`,
    "",
    "hit@k is the expected share of resumes whose source posting is in the top k. Postings with equal scores share the places at the cut: if t postings tie and m places are left, each gets credit m / t (at most 1).",
    "share only uses the matcher's skill share and nothing else. overlap only uses the count of shared skills. random order is the exact chance k / postings.",
    `Each resume is built from one posting: about ${numberWords[Math.round(keepChance * 4)]} quarters of its skills, ${numberWords[noiseMin]} to ${numberWords[noiseMax]} noise skills, and years and level in some.`,
    "When a resume has years or a level word, they are copied from its posting (years within one year), so those two signals are easy here and favor the matcher over the skills-only rows.",
    "share only and overlap only drop postings with score 0, so a source posting that shares no skill with the resume gets no credit from them.",
    "The labels are synthetic. The rates say nothing about real resumes, and this is not a hiring decision tool.",
    "",
  ];
  return lines.join("\n");
}
