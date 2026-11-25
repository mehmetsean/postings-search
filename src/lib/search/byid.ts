import { idPattern, parsePosting, type Posting } from "../posting";

export type GetDoc = (id: string) => Promise<unknown>;

export function isValidId(id: string): boolean {
  return idPattern.test(id);
}

export async function fetchPosting(get: GetDoc, id: string): Promise<Posting | null> {
  if (!isValidId(id)) return null;
  const source = await get(id);
  if (source === null) return null;
  return parsePosting(source, `Posting ${id}`);
}

export function isMissingDoc(error: unknown): boolean {
  const body = (error as { meta?: { body?: { found?: unknown } } } | null)?.meta?.body;
  return body?.found === false;
}
