import path from "node:path";
import { fileURLToPath } from "node:url";
import { readText } from "./fixture";
import { parsePosting, type Posting } from "./posting";

const here = path.dirname(fileURLToPath(import.meta.url));
export const defaultBulkFile = path.join(here, "..", "..", "data", "fixture", "postings.ndjson");

export type BulkEntry = { index: string; posting: Posting };

function parseLine(line: string, number: number): unknown {
  try {
    return JSON.parse(line);
  } catch {
    throw new Error(`Bulk line ${number} is not valid JSON`);
  }
}

function checkAction(action: unknown, number: number): void {
  const inner = (action as { index?: unknown } | null)?.index;
  const ok = typeof action === "object" && inner !== null && typeof inner === "object" && !Array.isArray(inner);
  if (!ok) throw new Error(`Bulk line ${number}: action line must be an index action`);
}

export function parseBulk(text: string, index: string): BulkEntry[] {
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  if (lines.length === 0) throw new Error("Bulk file is empty");
  if (lines.length % 2 !== 0) throw new Error("Bulk file has an odd number of lines");
  const seen = new Set<string>();
  const entries: BulkEntry[] = [];
  for (let i = 0; i < lines.length; i += 2) {
    checkAction(parseLine(lines[i] as string, i + 1), i + 1);
    const posting = parsePosting(parseLine(lines[i + 1] as string, i + 2), `Bulk line ${i + 2}`);
    if (seen.has(posting.id)) throw new Error(`Bulk line ${i + 2}, field id: Duplicate id`);
    seen.add(posting.id);
    entries.push({ index, posting });
  }
  return entries;
}

export function loadBulk(index: string, file: string = defaultBulkFile): BulkEntry[] {
  return parseBulk(readText(file), index);
}

export function toOperations(entries: BulkEntry[]): Record<string, unknown>[] {
  return entries.flatMap((e) => [{ index: { _index: e.index, _id: e.posting.id } }, e.posting]);
}
