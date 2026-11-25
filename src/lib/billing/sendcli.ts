export type Outcome = { code: number; line: string };

export function webhookUrl(base: string): { url: string } | Outcome {
  let parsed: URL;
  try {
    parsed = new URL("/api/stripe/webhook", base);
  } catch {
    return { code: 1, line: "APP_URL is not a valid address" };
  }
  if (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
    return { code: 2, line: "APP_URL must point to 127.0.0.1 or localhost" };
  }
  return { url: parsed.toString() };
}

export function describeAnswer(status: number, text: string): Outcome {
  const line = `${status} ${text}`;
  let result: unknown;
  try {
    result = (JSON.parse(text) as { result?: unknown } | null)?.result;
  } catch {
    result = undefined;
  }
  if (status >= 200 && status < 300 && result === "ignored") {
    return { code: 1, line: `${line}\nIgnored: this event type does not change anything` };
  }
  return { code: status >= 200 && status < 300 ? 0 : 1, line };
}

export function describeFailure(error: unknown, origin: string): string {
  const name = (error as { name?: string } | null)?.name;
  if (name === "TimeoutError" || name === "AbortError") return `No answer from ${origin} in 15 seconds`;
  const code = ((error as { cause?: { code?: unknown } } | null)?.cause?.code ?? "") as unknown;
  const detail = typeof code === "string" && /^[A-Z_]{1,40}$/.test(code) ? ` (${code})` : "";
  return `Could not reach ${origin}${detail}. Is the app running?`;
}
