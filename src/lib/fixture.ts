import { readFileSync } from "node:fs";
import path from "node:path";
import { parsePostings, type Posting } from "./posting";

export function loadFixture(): Posting[] {
  const file = path.join(process.cwd(), "data", "fixture", "postings.json");
  return parsePostings(JSON.parse(readFileSync(file, "utf8")));
}
