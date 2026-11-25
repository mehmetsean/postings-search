export const benchQueries = [
  "q=sql",
  "q=data+analyst",
  "q=power+bi+dax",
  "q=senior+engineer&remote=remote",
  "remote=remote&seniority=senior",
  "skills=python,sql",
  "location=austin+tx",
  "salaryMin=120000&salaryMax=150000",
  "postedWithin=7",
  "q=dbt&sort=date",
  "q=forecasting&seniority=mid&postedWithin=30",
  "pageSize=20",
  "sort=date",
  "skills=excel&remote=hybrid&salaryMin=80000",
  "q=project+manager&location=boston",
  "q=optimization&skills=python",
  "seniority=lead&salaryMin=150000",
  "q=reporting&page=3&pageSize=20",
  "q=playwright+typescript",
  "location=berlin&q=data",
];

export function percentile(values: number[], p: number): number {
  if (values.length === 0) throw new Error("No values");
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.max(0, rank - 1)] as number;
}

function oneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

export function summary(values: number[]): { count: number; p50: number; p95: number } {
  return { count: values.length, p50: oneDecimal(percentile(values, 50)), p95: oneDecimal(percentile(values, 95)) };
}

export async function runPool<T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < tasks.length) {
      const index = next;
      next += 1;
      results[index] = await (tasks[index] as () => Promise<T>)();
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

export type Answer = { total: number; ids: string[] };
export type Comparison = { sameTotal: boolean; sameIds: boolean | null; agree: boolean };

export function compareAnswers(es: Answer, scan: Answer, hasText: boolean): Comparison {
  const sameTotal = es.total === scan.total;
  const sameIds = hasText ? null : es.ids.length === scan.ids.length && es.ids.every((id, i) => id === scan.ids[i]);
  return { sameTotal, sameIds, agree: sameTotal && sameIds !== false };
}

export function countAgree(list: Comparison[]): number {
  return list.filter((item) => item.agree).length;
}

export function isLocalUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname;
    return host === "127.0.0.1" || host === "localhost";
  } catch {
    return false;
  }
}
