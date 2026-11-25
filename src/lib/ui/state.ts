import { remotePolicies, seniorities } from "../posting";

export const pageSize = 10;
export const maxWindow = 1000;

export function lastPage(total: number): number {
  const reachable = Math.min(total, maxWindow);
  return Math.max(1, Math.ceil(reachable / pageSize));
}

export type UiState = {
  q: string;
  remote?: (typeof remotePolicies)[number];
  seniority?: (typeof seniorities)[number];
  skills: string[];
  salaryMin?: number;
  salaryMax?: number;
  postedWithin?: number;
  sort: "relevance" | "date";
  page: number;
};

export const emptyState: UiState = { q: "", skills: [], sort: "relevance", page: 1 };

const control = /[\p{Cc}\u202A-\u202E\u2066-\u2069\uFEFF]/gu;

function oneOf<T extends string>(raw: string | null, list: readonly T[]): T | undefined {
  return list.find((item) => item === raw);
}

function whole(raw: string | null, min: number, max: number): number | undefined {
  if (raw === null || !/^[0-9]{1,9}$/.test(raw)) return undefined;
  const value = Number(raw);
  return value >= min && value <= max ? value : undefined;
}

function readSkills(raw: string | null): string[] {
  if (raw === null) return [];
  const items = raw
    .replace(/\s/g, " ")
    .replace(control, "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length >= 1 && item.length <= 40);
  return [...new Set(items)].sort().slice(0, 10);
}

export function normalizeQ(raw: string): string {
  const clean = raw.replace(/\s/g, " ").replace(control, "").replace(/ +/g, " ").trim().toLowerCase();
  let cut = clean.slice(0, 200);
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return cut.trim();
}

export function readState(search: string): UiState {
  const input = new URLSearchParams(search);
  const q = normalizeQ(input.get("q") ?? "");
  const salaryMin = whole(input.get("salaryMin"), 0, 10000000);
  let salaryMax = whole(input.get("salaryMax"), 0, 10000000);
  if (salaryMin !== undefined && salaryMax !== undefined && salaryMax < salaryMin) salaryMax = undefined;
  return {
    q,
    remote: oneOf(input.get("remote"), remotePolicies),
    seniority: oneOf(input.get("seniority"), seniorities),
    skills: readSkills(input.get("skills")),
    salaryMin,
    salaryMax,
    postedWithin: whole(input.get("postedWithin"), 1, 365),
    sort: input.get("sort") === "date" ? "date" : "relevance",
    page: whole(input.get("page"), 1, 100) ?? 1,
  };
}

export function stateToQuery(state: UiState): string {
  const out = new URLSearchParams();
  if (state.q !== "") out.set("q", state.q);
  if (state.remote !== undefined) out.set("remote", state.remote);
  if (state.seniority !== undefined) out.set("seniority", state.seniority);
  if (state.skills.length > 0) out.set("skills", state.skills.join(","));
  if (state.salaryMin !== undefined) out.set("salaryMin", String(state.salaryMin));
  if (state.salaryMax !== undefined) out.set("salaryMax", String(state.salaryMax));
  if (state.postedWithin !== undefined) out.set("postedWithin", String(state.postedWithin));
  if (state.sort !== "relevance") out.set("sort", state.sort);
  if (state.page !== 1) out.set("page", String(state.page));
  return out.toString();
}

export function withChange(state: UiState, patch: Partial<UiState>): UiState {
  return { ...state, page: 1, ...patch };
}

export function apiQuery(state: UiState): string {
  const base = stateToQuery(state);
  return `${base}${base === "" ? "" : "&"}pageSize=${pageSize}`;
}

export type SalaryResult =
  | { ok: true; salaryMin: number | undefined; salaryMax: number | undefined }
  | { ok: false; message: string };

export function readSalary(minText: string, maxText: string): SalaryResult {
  const parts = [
    { name: "Minimum", text: minText.trim() },
    { name: "Maximum", text: maxText.trim() },
  ].map((part) => ({ ...part, value: part.text === "" ? undefined : whole(part.text, 0, 10000000) }));
  for (const part of parts) {
    if (part.text !== "" && part.value === undefined) {
      return { ok: false, message: `${part.name} salary must be a whole number from 0 to 10000000` };
    }
  }
  const [min, max] = parts;
  if (min?.value !== undefined && max?.value !== undefined && max.value < min.value) {
    return { ok: false, message: "Maximum salary must not be below minimum salary" };
  }
  return { ok: true, salaryMin: min?.value, salaryMax: max?.value };
}
