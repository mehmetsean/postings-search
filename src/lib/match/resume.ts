import { skillVocabulary } from "../generate/generate";
import { seniorities } from "../posting";

export type Seniority = (typeof seniorities)[number];
export type Profile = { skills: string[]; years: number | null; seniority: Seniority | null };

export const maxResumeChars = 20000;
export const maxYears = 40;

const before = "(?<![\\p{L}\\p{N}_])";
const after = "(?![\\p{L}\\p{N}_])";

function escape(words: string): string {
  return words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
}

export function wordPattern(alternatives: string[]): RegExp {
  return new RegExp(`${before}(?:${alternatives.map(escape).join("|")})${after}`, "iu");
}

const skillPatterns = skillVocabulary.map((skill) => ({ skill, pattern: wordPattern([skill]) }));

export function findSkills(text: string): string[] {
  return skillPatterns.filter((item) => item.pattern.test(text)).map((item) => item.skill);
}

const yearsPattern = /(?<![\d.])(\d{1,2})(?:\.\d+)?[\s+-]{0,3}(?:years?|yrs?)(?![\p{L}\p{N}_])/giu;

export function findYears(text: string): number | null {
  let best: number | null = null;
  for (const match of text.matchAll(yearsPattern)) {
    const years = Number(match[1]);
    if (years <= maxYears && (best === null || years > best)) best = years;
  }
  return best;
}

const seniorityWords: [Seniority, string[]][] = [
  ["intern", ["intern", "internship"]],
  ["junior", ["junior", "jr"]],
  ["mid", ["mid-level", "mid level", "midlevel"]],
  ["senior", ["senior", "sr"]],
  ["staff", ["staff"]],
  ["lead", ["lead"]],
];

const seniorityPatterns = seniorityWords.map(([level, words]) => ({ level, pattern: wordPattern(words) }));

export function findSeniority(text: string): Seniority | null {
  let best: Seniority | null = null;
  for (const item of seniorityPatterns) {
    if (item.pattern.test(text)) best = item.level;
  }
  return best;
}

export function checkLength(text: string): string | null {
  if (text.length <= maxResumeChars) return null;
  return `The resume text is too long: ${maxResumeChars.toLocaleString("en-US")} characters at most, and this one has ${text.length.toLocaleString("en-US")}.`;
}

export function parseResume(text: string): Profile {
  const tooLong = checkLength(text);
  if (tooLong !== null) throw new Error(tooLong);
  return { skills: findSkills(text), years: findYears(text), seniority: findSeniority(text) };
}
