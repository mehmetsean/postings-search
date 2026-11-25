import { z } from "zod";
import { idPattern, isBlank } from "../posting";
import { readState, stateToQuery } from "../ui/state";

export const projectId = "demo-postings-search";

export const limits = { title: 200, company: 120, name: 60, query: 8000, searches: 20 } as const;

export const postingsPath = (uid: string) => `users/${uid}/savedPostings`;
export const searchesPath = (uid: string) => `users/${uid}/savedSearches`;
export const entitlementPath = (uid: string) => `users/${uid}/entitlements/alerts`;

export type SavedPosting = { postingId: string; title: string; company: string };
export type SavedSearch = { id: string; name: string; query: string };
export type Entitlement = { active: boolean; updatedAt: Date };

export type Result<T> = { ok: true; value: T } | { ok: false; message: string };

export const searchesFull = `You can save ${limits.searches} searches. Remove one first.`;

export const slotIds: string[] = Array.from({ length: limits.searches }, (_, i) => `s${i + 1}`);

export function freeSlots(used: string[]): string[] {
  return slotIds.filter((slot) => !used.includes(slot));
}

export function freeSlot(used: string[]): string | null {
  return freeSlots(used)[0] ?? null;
}

export function canonicalQuery(search: string): string {
  return stateToQuery({ ...readState(search), page: 1 });
}

const control = /\p{Cc}/u;

function goodText(value: string, max: number): boolean {
  return !isBlank(value) && value.length <= max && !control.test(value);
}

export function toSavedPosting(input: { id: string; title: string; company: string }): Result<SavedPosting> {
  const title = input.title.trim();
  const company = input.company.trim();
  const ok = idPattern.test(input.id) && goodText(title, limits.title) && goodText(company, limits.company);
  if (!ok) return { ok: false, message: "This posting cannot be saved" };
  return { ok: true, value: { postingId: input.id, title, company } };
}

export function toSavedSearch(name: string, search: string, usedSlots: string[]): Result<SavedSearch> {
  const clean = name.trim();
  if (isBlank(clean) || control.test(clean)) return { ok: false, message: "Give the search a name" };
  if (clean.length > limits.name) return { ok: false, message: `The name can have at most ${limits.name} characters` };
  const id = freeSlot(usedSlots);
  if (id === null) return { ok: false, message: searchesFull };
  return { ok: true, value: { id, name: clean, query: canonicalQuery(search) } };
}

export function readEntitlement(data: unknown): boolean {
  return typeof data === "object" && data !== null && "active" in data && data.active === true;
}

const postingDoc = z.object({ postingId: z.string(), title: z.string(), company: z.string() });
const searchDoc = z.object({ name: z.string(), query: z.string() });

export function readSavedPosting(data: unknown): SavedPosting | null {
  const parsed = postingDoc.safeParse(data);
  if (!parsed.success) return null;
  const { postingId, title, company } = parsed.data;
  if (!idPattern.test(postingId) || !goodText(title, limits.title) || !goodText(company, limits.company)) return null;
  return { postingId, title, company };
}

export function readSavedSearch(id: string, data: unknown): SavedSearch | null {
  const parsed = searchDoc.safeParse(data);
  if (!parsed.success || !slotIds.includes(id) || !goodText(parsed.data.name, limits.name)) return null;
  return { id, name: parsed.data.name, query: canonicalQuery(parsed.data.query) };
}
