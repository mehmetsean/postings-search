import path from "node:path";
import type { Posting } from "../posting";

export const baseDate = "2026-11-24";
const maxCount = 1000000;
const maxSeed = 4294967295;
const spanDays = 180;

export type Random = { next: () => number; int: (n: number) => number; pick: <T>(list: readonly T[]) => T; chance: (p: number) => boolean };

export function makeRandom(seed: number): Random {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  return { next, int, pick: (list) => list[int(list.length)] as never, chance: (p) => next() < p };
}

type Role = { title: string; skills: string[]; base: number; tasks: string[] };

const roles: Role[] = [
  { title: "Data Analyst", skills: ["sql", "excel", "python", "tableau", "power bi", "statistics"], base: 70000, tasks: ["answer questions with queries", "build weekly dashboards", "check data quality"] },
  { title: "BI Developer", skills: ["power bi", "dax", "sql", "data modeling", "excel"], base: 85000, tasks: ["build semantic models", "tune report speed", "document metrics"] },
  { title: "Analytics Engineer", skills: ["dbt", "sql", "python", "data modeling", "airflow"], base: 100000, tasks: ["maintain tested models", "review pull requests", "own the metrics layer"] },
  { title: "Data Engineer", skills: ["python", "sql", "spark", "airflow", "kafka", "docker"], base: 110000, tasks: ["run batch pipelines", "load events into the warehouse", "watch job failures"] },
  { title: "Data Scientist", skills: ["python", "statistics", "sql", "forecasting", "pytorch"], base: 115000, tasks: ["train forecast models", "report model error", "run experiments"] },
  { title: "Operations Analyst", skills: ["excel", "sql", "lean", "reporting", "simulation"], base: 65000, tasks: ["track shipment delays", "map process steps", "cut late orders"] },
  { title: "Supply Planner", skills: ["excel", "forecasting", "erp", "reporting", "wms"], base: 62000, tasks: ["prepare stock plans", "balance warehouse supply", "review demand signals"] },
  { title: "Finance Analyst", skills: ["excel", "sql", "reconciliation", "gaap", "reporting"], base: 72000, tasks: ["explain monthly variances", "support the close", "join ledger extracts"] },
  { title: "Software Engineer", skills: ["typescript", "react", "postgres", "docker", "kubernetes", "css"], base: 105000, tasks: ["build small services", "fix accessibility bugs", "review code"] },
  { title: "QA Engineer", skills: ["playwright", "typescript", "ci", "docker", "python"], base: 85000, tasks: ["write browser tests", "keep the suite fast", "triage flaky runs"] },
  { title: "Project Manager", skills: ["project management", "reporting", "wms", "leadership", "erp"], base: 90000, tasks: ["run a rollout", "track risks", "report status to sponsors"] },
  { title: "Optimization Analyst", skills: ["optimization", "python", "milp", "simulation", "sql"], base: 98000, tasks: ["model staff scheduling", "test plans with a solver", "compare scenarios"] },
];

export const skillVocabulary: string[] = [...new Set(roles.flatMap((role) => role.skills))].sort();

const places = [
  { city: "Columbus, OH", currency: "USD" }, { city: "Austin, TX", currency: "USD" }, { city: "Denver, CO", currency: "USD" },
  { city: "Memphis, TN", currency: "USD" }, { city: "Chicago, IL", currency: "USD" }, { city: "Boston, MA", currency: "USD" },
  { city: "Portland, ME", currency: "USD" }, { city: "Seattle, WA", currency: "USD" }, { city: "Atlanta, GA", currency: "USD" },
  { city: "Minneapolis, MN", currency: "USD" }, { city: "Dallas, TX", currency: "USD" }, { city: "Buffalo, NY", currency: "USD" },
  { city: "London, UK", currency: "GBP" }, { city: "Manchester, UK", currency: "GBP" },
  { city: "Berlin, DE", currency: "EUR" }, { city: "Munich, DE", currency: "EUR" },
];

const seniorities = [
  { name: "intern", weight: 4, factor: 0.5, years: [0, 0] },
  { name: "junior", weight: 18, factor: 0.75, years: [0, 2] },
  { name: "mid", weight: 35, factor: 1, years: [2, 5] },
  { name: "senior", weight: 25, factor: 1.3, years: [5, 9] },
  { name: "staff", weight: 10, factor: 1.6, years: [8, 14] },
  { name: "lead", weight: 8, factor: 1.5, years: [7, 15] },
] as const;

const policies = ["onsite", "hybrid", "remote"] as const;
const prefixes = ["Example", "Sample", "Demo", "Placeholder"];
const suffixes = ["Logistics Co", "Freight Group", "Retail Inc", "Health Partners", "Energy Works", "Foods Ltd", "Systems", "Finance Group", "Manufacturing", "Analytics Lab"];
const closers = ["The team works in short cycles.", "You work with a small group of peers.", "Reviews and tests are part of the job.", "The role reports to the head of the area.", "Numbers are shared in a weekly meeting."];

function title(role: Role, level: string): string {
  if (level === "mid") return role.title;
  if (level === "intern") return `${role.title} Intern`;
  return `${level[0]?.toUpperCase()}${level.slice(1)} ${role.title}`;
}

function pickWeighted(random: Random): (typeof seniorities)[number] {
  let roll = random.int(100);
  for (const level of seniorities) {
    if (roll < level.weight) return level;
    roll -= level.weight;
  }
  return seniorities[2];
}

function pickSkills(random: Random, role: Role): string[] {
  const pool = [...role.skills];
  const count = 2 + random.int(Math.min(4, pool.length - 1));
  const chosen: string[] = [];
  while (chosen.length < count) chosen.push(pool.splice(random.int(pool.length), 1)[0] as string);
  return chosen;
}

function postedDate(random: Random): string {
  const [y, m, d] = baseDate.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d - random.int(spanDays))).toISOString().slice(0, 10);
}

function salary(random: Random, role: Role, factor: number, currency: string): [number | null, number | null] {
  if (random.chance(0.08)) return [null, null];
  const scale = currency === "USD" ? 1 : 0.8;
  const low = Math.round((role.base * factor * scale * (0.9 + random.next() * 0.2)) / 1000) * 1000;
  const high = Math.round((low * (1.1 + random.next() * 0.15)) / 1000) * 1000;
  return [low, high];
}

function makeOne(random: Random, index: number): Posting {
  const role = random.pick(roles);
  const level = pickWeighted(random);
  const place = random.pick(places);
  const policy = random.pick(policies);
  const id = `gen-${String(index + 1).padStart(6, "0")}`;
  const skills = pickSkills(random, role);
  const [low, high] = salary(random, role, level.factor, place.currency);
  const task = random.pick(role.tasks);
  return {
    id,
    title: title(role, level.name),
    company: `${random.pick(prefixes)} ${random.pick(suffixes)}`,
    location: policy === "remote" && random.chance(0.4) ? `Remote, ${place.city.slice(-2)}` : place.city,
    remote_policy: policy,
    seniority: level.name,
    salary_min: low,
    salary_max: high,
    currency: place.currency as Posting["currency"],
    skills,
    years_experience: level.years[0] + random.int(level.years[1] - level.years[0] + 1),
    posted_date: postedDate(random),
    source: "synthetic",
    url: `https://example.com/jobs/${id}`,
    description: `You ${task} and use ${skills.join(", ")} every week. ${random.pick(closers)}`,
  };
}

function wholeNumber(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

export function generatePostings(count: number, seed: number): Posting[] {
  if (!wholeNumber(count, 1, maxCount)) throw new Error(`count must be a whole number from 1 to ${maxCount}`);
  if (!wholeNumber(seed, 0, maxSeed)) throw new Error(`seed must be a whole number from 0 to ${maxSeed}`);
  const random = makeRandom(seed);
  return Array.from({ length: count }, (_, index) => makeOne(random, index));
}

export function toJson(list: Posting[]): string {
  return `[\n${list.map((p) => JSON.stringify(p)).join(",\n")}\n]\n`;
}

export function toNdjson(list: Posting[], index: string = "postings"): string {
  const action = JSON.stringify({ index: { _index: index } });
  return list.map((p) => `${action}\n${JSON.stringify(p)}\n`).join("");
}

export const maxInRepo = 5000;

export function checkOutside(out: string, count: number, root: string): void {
  const relative = path.relative(root, path.resolve(out));
  const inside = !relative.startsWith("..") && !path.isAbsolute(relative);
  if (inside && count > maxInRepo) {
    throw new Error(`Refusing to write ${count} records inside the repository (more than ${maxInRepo}): use a folder outside it`);
  }
}

export type Args = { count: number; seed: number; out: string; format: "json" | "ndjson" | "both" };

function numberOption(name: string, raw: string | undefined, fallback: number | undefined): number {
  if (raw === undefined) {
    if (fallback === undefined) throw new Error(`--${name} is required`);
    return fallback;
  }
  if (!/^[0-9]{1,10}$/.test(raw)) throw new Error(`--${name} must be a whole number`);
  return Number(raw);
}

export function parseArgs(argv: string[]): Args {
  const values = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i] ?? "";
    if (!["--count", "--seed", "--out", "--format"].includes(key)) throw new Error(`Unknown option ${key}`);
    values.set(key.slice(2), argv[i + 1] ?? "");
  }
  const out = values.get("out");
  if (out === undefined || out === "") throw new Error("--out is required");
  const format = values.get("format") ?? "both";
  if (format !== "json" && format !== "ndjson" && format !== "both") throw new Error("--format must be json, ndjson or both");
  return { count: numberOption("count", values.get("count"), undefined), seed: numberOption("seed", values.get("seed"), 1), out, format };
}
