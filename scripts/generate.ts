import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkOutside, generatePostings, parseArgs, toJson, toNdjson } from "../src/lib/generate/generate";

try {
  const args = parseArgs(process.argv.slice(2));
  checkOutside(args.out, args.count, path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  const list = generatePostings(args.count, args.seed);
  mkdirSync(args.out, { recursive: true });
  if (args.format !== "ndjson") writeFileSync(path.join(args.out, "postings.json"), toJson(list));
  if (args.format !== "json") writeFileSync(path.join(args.out, "postings.ndjson"), toNdjson(list));
  console.log(`Wrote ${list.length} synthetic postings (seed ${args.seed}) to ${args.out}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "generate failed");
  console.error("Usage: npm run generate -- --count <n> --seed <n> --out <folder> [--format json|ndjson|both]");
  process.exit(1);
}
