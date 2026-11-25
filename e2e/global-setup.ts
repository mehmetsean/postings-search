import { execFileSync } from "node:child_process";
import Redis from "ioredis";
import { e2eIndex, esUrl, redisUrl } from "./env";

export async function clearKeys(patterns: string[]): Promise<void> {
  const redis = new Redis(redisUrl, { lazyConnect: true });
  await redis.connect();
  for (const pattern of patterns) {
    const keys = await redis.keys(pattern);
    if (keys.length > 0) await redis.del(keys);
  }
  redis.disconnect();
}

export default async function globalSetup(): Promise<void> {
  execFileSync("npx", ["tsx", "scripts/load-index.ts"], {
    stdio: "inherit",
    env: { ...process.env, ES_URL: esUrl, ES_INDEX: e2eIndex },
  });
  await clearKeys(["rate:*", "search:*"]);
}
