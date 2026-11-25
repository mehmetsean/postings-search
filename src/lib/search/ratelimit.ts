export const requestLimit = 60;
export const windowSeconds = 60;

export type Counter = {
  incr(key: string, ttlSeconds: number): Promise<number>;
};

export type RateResult = { allowed: boolean; retryAfter: number };

export async function checkRate(counter: Counter, address: string, nowMs: number): Promise<RateResult> {
  const nowSeconds = Math.floor(nowMs / 1000);
  const window = Math.floor(nowSeconds / windowSeconds);
  const retryAfter = (window + 1) * windowSeconds - nowSeconds;
  try {
    const count = await counter.incr(`rate:${address}:${window}`, windowSeconds);
    return { allowed: count <= requestLimit, retryAfter };
  } catch {
    return { allowed: true, retryAfter };
  }
}
