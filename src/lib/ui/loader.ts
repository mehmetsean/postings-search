import { errorMessage, parseSearchResponse, type SearchData } from "./response";

export const searchDelayMs = 250;
export const searchTimeoutMs = 10000;

export type LoadResult =
  | { kind: "ok"; data: SearchData }
  | { kind: "error"; status: number; message: string };

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export function createLoader(fetchFn: FetchFn, onResult: (result: LoadResult) => void) {
  let current: AbortController | null = null;

  async function ask(query: string, control: AbortController): Promise<LoadResult> {
    try {
      const response = await fetchFn(`/api/search?${query}`, { signal: control.signal });
      const body: unknown = await response.json().catch(() => null);
      const data = response.ok ? parseSearchResponse(body) : null;
      if (data !== null) return { kind: "ok", data };
      return { kind: "error", status: response.status, message: errorMessage(response.status) };
    } catch {
      return { kind: "error", status: 0, message: errorMessage(0) };
    }
  }

  async function run(query: string, control: AbortController): Promise<LoadResult> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<LoadResult>((resolve) => {
      timer = setTimeout(() => {
        control.abort();
        resolve({ kind: "error", status: 0, message: errorMessage(0) });
      }, searchTimeoutMs);
    });
    const result = await Promise.race([ask(query, control), late]);
    clearTimeout(timer);
    return result;
  }

  return {
    load(query: string): void {
      current?.abort();
      const control = new AbortController();
      current = control;
      void run(query, control).then((result) => {
        if (current === control) onResult(result);
      });
    },
    cancel(): void {
      current?.abort();
      current = null;
    },
  };
}

export function createDebounce<T>(fn: (value: T) => void, delayMs: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let waiting: { value: T } | null = null;

  function clear(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function flush(): void {
    clear();
    if (waiting === null) return;
    const { value } = waiting;
    waiting = null;
    fn(value);
  }

  return {
    call(value: T): void {
      clear();
      waiting = { value };
      timer = setTimeout(flush, delayMs);
    },
    flush,
    pending(): T | undefined {
      return waiting === null ? undefined : waiting.value;
    },
    cancel(): void {
      clear();
      waiting = null;
    },
  };
}
