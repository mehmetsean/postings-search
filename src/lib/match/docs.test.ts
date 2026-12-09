import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { skillVocabulary } from "../generate/generate";
import { parsePostings } from "../posting";
import { evalCount, evalSeed } from "./config";
import { evaluate, formatReport, keepChance, makeResumes, noiseMax, noiseMin, numberWords } from "./eval";
import { matchLimit } from "../../components/MatchPage";
import { maxResumeChars } from "./resume";
import { weights } from "./score";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (...parts: string[]) => readFileSync(path.join(root, ...parts), "utf8");
const readme = read("README.md");
const spec = read("docs", "spec.md");
const adr = read("docs", "adr", "0007-resume-matching.md");

const file = "docs/eval/match.txt";
const saved = read(file);

type Row = string[];

function savedRows(text: string): Row[] {
  const rows: Row[] = [];
  for (const line of text.split("\n")) {
    const m = /^(matcher|share only|overlap only|random order)\s+(\d\.\d{3})\s+(\d\.\d{3})\s+(\d\.\d{3})$/.exec(line);
    if (m !== null) rows.push([m[1] as string, m[2] as string, m[3] as string, m[4] as string]);
  }
  return rows;
}

function readmeRows(): Row[] {
  const block = /<!-- match-eval:start -->([\s\S]*?)<!-- match-eval:end -->/.exec(readme)?.[1] ?? "";
  const rows: Row[] = [];
  for (const line of block.split("\n")) {
    const cells = line.split("|").map((cell) => cell.trim());
    if (cells.length === 6 && /^\d\.\d{3}$/.test(cells[2] ?? "")) rows.push(cells.slice(1, 5));
  }
  return rows;
}

describe("README numbers for the match eval", () => {
  it("names a saved file that exists with a date and a command", () => {
    expect(readme).toContain(`\`${file}\``);
    expect(existsSync(path.join(root, file))).toBe(true);
    expect(saved).toContain("command: npm run match-eval");
    expect(saved).toMatch(/^date: \d{4}-\d{2}-\d{2}$/m);
    expect(readdirSync(path.join(root, "docs", "eval"))).toEqual([path.basename(file)]);
  });

  it("quotes every table row exactly as the saved file prints it", () => {
    const quoted = readmeRows();
    const printed = savedRows(saved);
    expect(quoted).toHaveLength(4);
    expect(printed).toEqual(quoted);
  });

  it("says the matcher is above both skills-only rows and all are above random order, from the saved numbers", () => {
    const [matcher, share, overlap, random] = savedRows(saved);
    expect(readme).toContain("The matcher is above both skills-only rows at every k, and all three are above random order.");
    for (const i of [1, 2, 3]) {
      expect(Number(matcher?.[i])).toBeGreaterThan(Number(share?.[i]));
      expect(Number(matcher?.[i])).toBeGreaterThan(Number(overlap?.[i]));
      expect(Number(share?.[i]) > Number(random?.[i]) && Number(overlap?.[i]) > Number(random?.[i])).toBe(true);
    }
  });

  it("quotes the tie count the saved file prints", () => {
    const m = /for (\d+) of (\d+) resumes/.exec(saved);
    expect(m).not.toBeNull();
    expect(readme).toContain(`For ${m?.[1]} of ${m?.[2]} resumes the source posting has the same matcher score`);
  });

  it("ties the prose about the resume maker to its constants", () => {
    expect(keepChance * 4).toBe(3);
    expect(readme).toContain(`keeps about ${numberWords[keepChance * 4]} quarters of each posting's skills, adds ${numberWords[noiseMin]} to ${numberWords[noiseMax]} noise skills`);
    expect(saved).toContain(`about ${numberWords[keepChance * 4]} quarters of its skills, ${numberWords[noiseMin]} to ${numberWords[noiseMax]} noise skills`);
  });

  it("is what the code prints for the same seed", () => {
    const postings = parsePostings(JSON.parse(read("data", "demo", "postings.json")));
    const result = evaluate(postings, makeResumes(postings, evalCount, evalSeed));
    const date = /^date: (\S+)$/m.exec(saved)?.[1] ?? "";
    expect(formatReport(result, { date, seed: evalSeed })).toBe(saved);
  }, 60_000);

  it("quotes the sizes, the seed, the limits and the weights that the code has", () => {
    const postings = parsePostings(JSON.parse(read("data", "demo", "postings.json")));
    expect(saved).toContain(`postings: ${postings.length} synthetic postings`);
    expect(saved).toContain(`resumes: ${evalCount} synthetic resumes, seed ${evalSeed}`);
    expect(readme).toContain(`It makes ${evalCount} synthetic resumes with seed ${evalSeed} from the ${postings.length} demo postings`);
    expect(readme).toContain(`It looks for the ${skillVocabulary.length} skill words`);
    expect(readme).toContain(`Read the ${matchLimit} top postings`);
    expect(readme).toContain(`up to ${maxResumeChars.toLocaleString("en-US")} characters`);
    expect(readme).toContain(`The score is ${weights.skills} for the share`);
    expect(readme).toContain(`${weights.years} for the years fit and ${weights.seniority} for the level fit`);
    expect(spec).toContain(`The score is ${weights.skills} times the skill share, plus ${weights.years} times the years fit, plus ${weights.seniority} times the level fit`);
    expect(spec).toContain(`(${skillVocabulary.length} words, \`skillVocabulary\`)`);
    expect(spec).toContain(`keyword matching on ${skillVocabulary.length} skill words`);
    expect(spec).toContain(`limited to ${maxResumeChars.toLocaleString("en-US")} characters`);
    expect(adr).toContain(`(weight ${weights.skills})`);
    expect(adr).toContain(`(${weights.years})`);
    expect(adr).toContain(`(${weights.seniority})`);
    expect(adr).toContain(`(${skillVocabulary.length} in the current list`);
    expect(adr).toContain(`Only the ${skillVocabulary.length} skills`);
  });
});

describe("docs for resume matching", () => {
  it("has no 'planned' line about resume matching left in any doc", () => {
    const docs = [readme, spec, read("DATA.md"), ...readdirSync(path.join(root, "docs", "adr")).map((name) => read("docs", "adr", name))];
    let found = 0;
    for (const text of docs) {
      for (const line of text.split("\n")) {
        if (/resume/i.test(line)) found += 1;
        expect(line).not.toMatch(/resume[^.]*(is|are) planned|planned[^.]*resume|7 of 7[^.]*planned/i);
      }
    }
    expect(found).toBeGreaterThan(10);
    expect(spec).toMatch(/Status: steps 1 to 7 of 7 are built/);
    expect(spec).toContain("Steps 1 to 7 are built.");
    for (const text of docs) expect(text).not.toMatch(/steps? 1 to 6\b|\b6 of 7/i);
    expect(readme).toContain("Status: steps 1 to 7 of 7.");
  });

  it("names only test files that exist", () => {
    const named = new Set([...spec.matchAll(/`((?:src|e2e-static)\/[\w./-]+\.tsx?)`/g)].map((m) => m[1] as string));
    expect(named.size).toBeGreaterThan(5);
    for (const name of named) expect(existsSync(path.join(root, name)), name).toBe(true);
  });

  it("prints the zero score footer line in the saved file", () => {
    expect(saved).toContain("share only and overlap only drop postings with score 0, so a source posting that shares no skill with the resume gets no credit from them.");
  });

  it("has the npm script and the docs folder the README names", () => {
    const scripts = (JSON.parse(read("package.json")) as { scripts: Record<string, string> }).scripts;
    expect(scripts["match-eval"]).toBe("tsx scripts/match-eval.ts");
    expect(existsSync(path.join(root, "scripts", "match-eval.ts"))).toBe(true);
  });
});
