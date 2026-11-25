import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evalCount, evalSeed } from "../src/lib/match/config";
import { evaluate, formatReport, makeResumes } from "../src/lib/match/eval";
import { parsePostings } from "../src/lib/posting";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const postings = parsePostings(JSON.parse(readFileSync(path.join(root, "data", "demo", "postings.json"), "utf8")));
const result = evaluate(postings, makeResumes(postings, evalCount, evalSeed));
const now = new Date();
const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n, i) => String(n).padStart(i === 0 ? 4 : 2, "0")).join("-");
const report = formatReport(result, { date, seed: evalSeed });
mkdirSync(path.join(root, "docs", "eval"), { recursive: true });
writeFileSync(path.join(root, "docs", "eval", `${date}.txt`), report);
console.log(report);
