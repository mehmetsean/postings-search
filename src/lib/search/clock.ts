export function fixedNowFrom(value: string | undefined): number | undefined {
  if (value === undefined || value === "") return undefined;
  const time = Date.parse(value);
  if (Number.isNaN(time)) throw new Error("SEARCH_NOW must be a date such as 2026-11-24T00:00:00Z");
  return time;
}
