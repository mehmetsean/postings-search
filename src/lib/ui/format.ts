function number(value: number): string {
  return value.toLocaleString("en-US");
}

export function salaryText(min: number | null, max: number | null, currency: string): string {
  if (min === null) return max === null ? "Salary not listed" : `${currency} up to ${number(max)}`;
  if (max === null) return `${currency} from ${number(min)}`;
  if (min === max) return `${currency} ${number(min)}`;
  return `${currency} ${number(min)} to ${number(max)}`;
}

const remoteNames: Record<string, string> = { onsite: "On site", hybrid: "Hybrid", remote: "Remote" };

export function remoteLabel(value: string): string {
  return remoteNames[value] ?? value;
}

export function seniorityLabel(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

export function postedLabel(date: string): string {
  return `Posted ${date}`;
}
