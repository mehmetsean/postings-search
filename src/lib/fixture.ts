import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parsePostings, type Posting } from "./posting";

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultFile = path.join(here, "..", "..", "data", "fixture", "postings.json");

export function readText(file: string): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(file));
  } catch {
    throw new Error("Fixture file cannot be read");
  }
}

export function loadFixture(file: string = defaultFile): Posting[] {
  let json: unknown;
  try {
    json = JSON.parse(readText(file));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error("Fixture is not valid JSON");
    throw error;
  }
  return parsePostings(json);
}
