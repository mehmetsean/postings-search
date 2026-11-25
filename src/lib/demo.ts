import { parsePostings, type Posting } from "./posting";

export const demoTimeoutMs = 10000;

export async function loadDemoPostings(base: string = process.env.NEXT_PUBLIC_BASE_PATH ?? ""): Promise<Posting[]> {
  const response = await fetch(`${base}/demo/postings.json`, { signal: AbortSignal.timeout(demoTimeoutMs) });
  if (!response.ok) throw new Error("Demo file not found");
  return parsePostings(await response.json());
}
