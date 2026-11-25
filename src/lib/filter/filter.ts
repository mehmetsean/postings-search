import type { Posting } from "../posting";
import type { SearchParams } from "../search/params";
import { cutoffDate } from "../search/query";
import { countWords, tokenize } from "./tokens";

export type Count = { value: string; count: number };
export type Facets = { remote: Count[]; seniority: Count[]; skills: Count[] };

export type Doc = {
  posting: Posting;
  title: Map<string, number>;
  skills: Map<string, number>;
  description: Map<string, number>;
  location: Set<string>;
  skillKeys: Set<string>;
};

export type FilterResult = { total: number; page: Doc[]; words: string[]; facets: Facets };

const boosts = { title: 3, skills: 2, description: 1 } as const;
const fields = ["title", "skills", "description"] as const;

export function prepare(postings: Posting[]): Doc[] {
  return postings.map((posting) => ({
    posting,
    title: countWords(posting.title),
    skills: countWords(posting.skills.join(" ")),
    description: countWords(posting.description),
    location: new Set(tokenize(posting.location)),
    skillKeys: new Set(posting.skills.map((skill) => skill.toLowerCase())),
  }));
}

function textScore(doc: Doc, words: string[], blocked: boolean): number {
  if (blocked) return -1;
  if (words.length === 0) return 0;
  let best = -1;
  for (const field of fields) {
    const counts = doc[field];
    if (!words.every((word) => counts.has(word))) continue;
    const sum = words.reduce((total, word) => total + (counts.get(word) ?? 0), 0);
    best = Math.max(best, boosts[field] * sum);
  }
  return best;
}

function overlaps(p: Posting, params: SearchParams): boolean {
  if (params.salaryMin === undefined && params.salaryMax === undefined) return true;
  if (p.currency !== "USD" || p.salary_min === null || p.salary_max === null) return false;
  if (params.salaryMin !== undefined && p.salary_max < params.salaryMin) return false;
  if (params.salaryMax !== undefined && p.salary_min > params.salaryMax) return false;
  return true;
}

type Rules = { locationWords: string[] | null; cutoff: string | null };

function otherOk(doc: Doc, params: SearchParams, rules: Rules): boolean {
  if (rules.locationWords !== null) {
    if (rules.locationWords.length === 0) return false;
    if (!rules.locationWords.every((word) => doc.location.has(word))) return false;
  }
  if (!params.skills.every((skill) => doc.skillKeys.has(skill))) return false;
  if (!overlaps(doc.posting, params)) return false;
  return rules.cutoff === null || doc.posting.posted_date >= rules.cutoff;
}

function top(counts: Map<string, number>, size: number): Count[] {
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || (a.value < b.value ? -1 : a.value > b.value ? 1 : 0))
    .slice(0, size);
}

function bump(counts: Map<string, number>, key: string): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function byId(a: Doc, b: Doc): number {
  return a.posting.id < b.posting.id ? -1 : a.posting.id > b.posting.id ? 1 : 0;
}

type Scored = { doc: Doc; score: number };

function order(sort: SearchParams["sort"]): (a: Scored, b: Scored) => number {
  if (sort === "date") {
    return (a, b) => (a.doc.posting.posted_date < b.doc.posting.posted_date ? 1 : a.doc.posting.posted_date > b.doc.posting.posted_date ? -1 : byId(a.doc, b.doc));
  }
  return (a, b) => b.score - a.score || byId(a.doc, b.doc);
}

export function runFilter(docs: Doc[], params: SearchParams, now: Date): FilterResult {
  const words = [...new Set(tokenize(params.q))];
  const blocked = params.q !== "" && words.length === 0;
  const rules: Rules = {
    locationWords: params.location === undefined ? null : tokenize(params.location),
    cutoff: params.postedWithin === undefined ? null : cutoffDate(now, params.postedWithin),
  };
  const matches: Scored[] = [];
  const remote = new Map<string, number>();
  const seniority = new Map<string, number>();
  const skills = new Map<string, number>();
  for (const doc of docs) {
    const score = textScore(doc, words, blocked);
    if (score < 0 || !otherOk(doc, params, rules)) continue;
    const remoteOk = params.remote === undefined || doc.posting.remote_policy === params.remote;
    const seniorityOk = params.seniority === undefined || doc.posting.seniority === params.seniority;
    if (seniorityOk) bump(remote, doc.posting.remote_policy);
    if (remoteOk) bump(seniority, doc.posting.seniority);
    if (!remoteOk || !seniorityOk) continue;
    for (const skill of doc.skillKeys) bump(skills, skill);
    matches.push({ doc, score });
  }
  matches.sort(order(params.sort));
  const from = (params.page - 1) * params.pageSize;
  const page = matches.slice(from, from + params.pageSize).map((item) => item.doc);
  return {
    total: matches.length,
    page,
    words,
    facets: { remote: top(remote, 3), seniority: top(seniority, 6), skills: top(skills, 20) },
  };
}
