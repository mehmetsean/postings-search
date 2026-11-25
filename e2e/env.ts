export const esUrl = process.env.ES_URL ?? "http://127.0.0.1:9200";
export const port = Number(process.env.E2E_PORT ?? 3100);
export const e2eIndex = "postings-e2e";

export function e2eRedisUrl(base: string): string {
  const url = new URL(base);
  url.pathname = "/2";
  return url.toString();
}

export const redisUrl = e2eRedisUrl(process.env.REDIS_URL ?? "redis://127.0.0.1:6379");
export const authPort = Number(process.env.E2E_AUTH_PORT ?? 9299);
