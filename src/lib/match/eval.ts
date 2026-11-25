import { makeRandom, skillVocabulary, type Random } from "../generate/generate";
import type { Posting } from "../posting";
import { parseResume } from "./resume";
import { baselineRank, rankMatches } from "./score";

export const ks = [1, 5, 10] as const;
export type K = (typeof ks)[number];
export type Hits = Record<K, number>;
export type LabeledResume = { text: string; target: string };
export type EvalResult = { resumes: number; postings: number; matcher: Hits; baseline: Hits };

const maxResumes = 100000;
const keepChance = 0.75;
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
  return shuffle(random, others).slice(0, 1 + random.int(3));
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

function count(ids: string[], target: string, hits: Hits): void {
  const at = ids.indexOf(target);
  for (const k of ks) if (at >= 0 && at < k) hits[k] += 1;
}

export function evaluate(postings: Posting[], resumes: LabeledResume[]): EvalResult {
  if (resumes.length === 0) throw new Error("resumes must not be empty");
  const matcher = emptyHits();
  const baseline = emptyHits();
  const top = Math.max(...ks);
  for (const resume of resumes) {
    const profile = parseResume(resume.text);
    count(rankMatches(profile, postings, top).map((m) => m.posting.id), resume.target, matcher);
    count(baselineRank(profile, postings, top), resume.target, baseline);
  }
  return { resumes: resumes.length, postings: postings.length, matcher, baseline };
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
    row("overlap only", (k) => result.baseline[k] / result.resumes),
    row("random order", (k) => k / result.postings),
    "",
    "hit@k is the share of resumes whose source posting is in the top k.",
    "overlap only ranks by the count of shared skills, ties by id. random order is the exact chance k / postings.",
    "Each resume is built from one posting: about three quarters of its skills, one to three noise skills, and years and level in some.",
    "Many postings list the same skills, so the source posting is often tied with others, which keeps hit@1 low.",
    "The labels are synthetic. The rates say nothing about real resumes, and this is not a hiring decision tool.",
    "",
  ];
  return lines.join("\n");
}
