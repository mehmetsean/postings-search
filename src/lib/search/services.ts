import { Client } from "@elastic/elasticsearch";
import Redis from "ioredis";
import { remoteAddress } from "./address";
import { isMissingDoc } from "./byid";
import type { Deps } from "./handler";
import { fixedNowFrom } from "./clock";
import { defaultIndex } from "./mapping";

export type Config = { esUrl: string; redisUrl: string; index: string; fixedNow?: number };

export type Services = { deps: Deps; getDoc: (id: string) => Promise<unknown>; es: Client; redis: Redis; close: () => Promise<void> };

export function configFromEnv(): Config {
  return {
    esUrl: process.env.ES_URL ?? "http://127.0.0.1:9200",
    redisUrl: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    index: process.env.ES_INDEX ?? defaultIndex,
    fixedNow: fixedNowFrom(process.env.SEARCH_NOW),
  };
}

function makeRedis(url: string): Redis {
  return new Redis(url, {
    lazyConnect: true,
    connectTimeout: 500,
    commandTimeout: 500,
    maxRetriesPerRequest: 1,
    retryStrategy: () => 2000,
  });
}

async function ready(redis: Redis): Promise<void> {
  if (redis.status === "wait") await redis.connect();
  else if (redis.status !== "ready") throw new Error("Redis not ready");
}

export function createServices(config: Config): Services {
  const es = new Client({ node: config.esUrl, maxRetries: 0, requestTimeout: 3000 });
  const redis = makeRedis(config.redisUrl);
  redis.on("error", () => undefined);
  const deps: Deps = {
    index: config.index,
    now: () => Date.now(),
    queryNow: config.fixedNow === undefined ? undefined : () => config.fixedNow as number,
    remoteAddress,
    async search(body) {
      const result = await es.search({ index: config.index, ...body, timeout: "2s" });
      return result as unknown as Awaited<ReturnType<Deps["search"]>>;
    },
    async cacheGet(key) {
      await ready(redis);
      return redis.get(key);
    },
    async cacheSet(key, value, ttl) {
      await ready(redis);
      await redis.set(key, value, "EX", ttl);
    },
    counter: {
      async incr(key, ttl) {
        await ready(redis);
        const done = await redis.multi().incr(key).expire(key, ttl, "NX").exec();
        const count = Number(done?.[0]?.[1]);
        if (!Number.isFinite(count)) throw new Error("Redis count failed");
        return count;
      },
    },
  };
  const getDoc = async (id: string): Promise<unknown> => {
    try {
      const result = await es.get({ index: config.index, id });
      return result._source ?? null;
    } catch (error) {
      if (isMissingDoc(error)) return null;
      throw error;
    }
  };
  const close = async () => {
    redis.disconnect();
    await es.close();
  };
  return { deps, getDoc, es, redis, close };
}

let shared: Services | undefined;

function sharedServices(): Services {
  shared ??= createServices(configFromEnv());
  return shared;
}

export function sharedDeps(): Deps {
  return sharedServices().deps;
}

export function sharedGetDoc(): (id: string) => Promise<unknown> {
  return sharedServices().getDoc;
}
