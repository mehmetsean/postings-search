import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { benchQueries, compareAnswers, countAgree, isLocalUrl, runPool, summary, type Comparison } from "../src/lib/bench/bench";
import { parseBulk } from "../src/lib/bulk";
import { readText } from "../src/lib/fixture";
import { prepare } from "../src/lib/filter/filter";
import { searchDocs } from "../src/lib/filter/respond";
import { baseDate, generatePostings, toNdjson } from "../src/lib/generate/generate";
import { handleSearch, type Deps } from "../src/lib/search/handler";
import { createIndex } from "../src/lib/search/load";
import { parseParams } from "../src/lib/search/params";
import { configFromEnv, createServices } from "../src/lib/search/services";
import { toOperations } from "../src/lib/bulk";

const count = 100000;
const seed = 42;
const concurrency = 8;
const repeats = 15;
const index = "postings-bench";
const now = Date.parse(`${baseDate}T00:00:00Z`);

function sh(command: string, args: string[]): string {
  try {
    return execFileSync(command, args, { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

function machineNote(): string {
  const chip = sh("sysctl", ["-n", "machdep.cpu.brand_string"]);
  const memory = Math.round(os.totalmem() / 1024 ** 3);
  return `Mac, ${chip}, ${os.cpus().length} cores, ${memory} GB memory, macOS ${sh("sw_vers", ["-productVersion"])}`;
}

function benchFolder(): string {
  const folder = process.env.BENCH_DIR;
  if (folder === undefined || folder === "") throw new Error("BENCH_DIR is not set: set it to a folder outside the repository for the 100000 generated records");
  return folder;
}

function table(rows: [string, { count: number; p50: number; p95: number }][]): string {
  const lines = ["mode                            requests   p50 ms   p95 ms"];
  for (const [name, s] of rows) lines.push(`${name.padEnd(32)}${String(s.count).padStart(8)}${s.p50.toFixed(1).padStart(9)}${s.p95.toFixed(1).padStart(9)}`);
  return lines.join("\n");
}

async function timed(deps: Deps, query: string): Promise<number> {
  const started = performance.now();
  const response = await handleSearch(new Request(`http://localhost/api/search?${query}`), deps);
  const body = (await response.json()) as { total?: number };
  if (response.status !== 200 || typeof body.total !== "number") throw new Error(`Query failed: ${query} (${response.status})`);
  return performance.now() - started;
}

async function total(deps: Deps, query: string): Promise<{ total: number; ids: string[] }> {
  const response = await handleSearch(new Request(`http://localhost/api/search?${query}`), deps);
  const body = (await response.json()) as { total: number; hits: { id: string }[] };
  return { total: body.total, ids: body.hits.map((hit) => hit.id) };
}

async function clearCache(redis: import("ioredis").default): Promise<void> {
  const stream = redis.scanStream({ match: `search:v1:${index}:*`, count: 200 });
  for await (const keys of stream) {
    if ((keys as string[]).length > 0) await redis.del(keys as string[]);
  }
}

async function main(): Promise<void> {
  const lines: string[] = [];
  const say = (line: string) => lines.push(line);
  const config = { ...configFromEnv(), index, redisUrl: process.env.REDIS_URL ?? "redis://127.0.0.1:6379/3" };
  if (!isLocalUrl(config.esUrl) || !isLocalUrl(config.redisUrl)) {
    throw new Error("ES_URL and REDIS_URL must point to 127.0.0.1 or localhost");
  }
  const services = createServices(config);
  try {
    const folder = benchFolder();
    mkdirSync(folder, { recursive: true });
    const records = generatePostings(count, seed);
    const file = path.join(folder, "postings.ndjson");
    writeFileSync(file, toNdjson(records, index));
    const entries = parseBulk(readText(file), index);
    const info = await services.es.info();

    const loadStart = performance.now();
    await createIndex(services.es, index);
    for (let i = 0; i < entries.length; i += 5000) {
      const result = await services.es.bulk({ operations: toOperations(entries.slice(i, i + 5000)) });
      if (result.errors) throw new Error("Elasticsearch rejected some documents");
    }
    await services.es.indices.refresh({ index });
    const loadSeconds = (performance.now() - loadStart) / 1000;
    const stored = await services.es.count({ index });
    if (stored.count !== count) throw new Error(`Index holds ${stored.count} documents, not ${count}`);

    const open: Deps = { ...services.deps, counter: { incr: async () => 1 }, queryNow: () => now, remoteAddress: () => "127.0.0.1" };
    const noCache: Deps = { ...open, cacheGet: async () => null, cacheSet: async () => undefined };

    const jobs = (deps: Deps) => benchQueries.flatMap((query) => Array.from({ length: repeats }, () => () => timed(deps, query)));
    await runPool(jobs(noCache).slice(0, 40), concurrency);
    const uncached = await runPool(jobs(noCache), concurrency);
    const single = await runPool(jobs(noCache), 1);

    await clearCache(services.redis);
    await runPool(benchQueries.map((query) => () => timed(open, query)), concurrency);
    const cached = await runPool(jobs(open), concurrency);
    await clearCache(services.redis);

    const prepareStart = performance.now();
    const docs = prepare(records);
    const prepareMs = performance.now() - prepareStart;
    const scan: number[] = [];
    const checks: string[] = [];
    const comparisons: Comparison[] = [];
    for (const query of benchQueries) {
      const parsed = parseParams(new URLSearchParams(query));
      if (!parsed.ok) throw new Error(`Bad bench query: ${query}`);
      let last = searchDocs(docs, parsed.params, new Date(now));
      for (let i = 0; i < repeats; i++) {
        const started = performance.now();
        last = searchDocs(docs, parsed.params, new Date(now));
        scan.push(performance.now() - started);
      }
      const es = await total(noCache, query);
      const scanAnswer = { total: last.total, ids: last.hits.map((hit) => String(hit.id)) };
      const result = compareAnswers(es, scanAnswer, query.includes("q="));
      comparisons.push(result);
      const idText = result.sameIds === null ? "ids not compared" : result.sameIds ? "ids same" : "IDS DIFFERENT";
      checks.push(`${query.padEnd(46)}${String(es.total).padStart(7)}${String(last.total).padStart(7)}   ${result.sameTotal ? "same" : "DIFFERENT"}   ${idText}`);
    }

    say("postings-search bench");
    say(`date: ${new Date().toLocaleDateString("en-CA")}`);
    say("command: npm run bench");
    say(`machine: ${machineNote()}`);
    say(`node: ${process.version}`);
    say(`elasticsearch: ${info.version.number}, one node in a container, 512 MB heap, index ${index} deleted after the run`);
    say(`records: ${count} synthetic postings, seed ${seed}, made by scripts/generate.ts into BENCH_DIR`);
    say(`load: ${loadSeconds.toFixed(1)} s for the bulk load and refresh`);
    say(`queries: ${benchQueries.length} fixed queries, concurrency ${concurrency}, ${repeats} repeats each, through handleSearch (the route logic)`);
    say("");
    say(table([["route, no cache", summary(uncached)], ["route, no cache, one at a time", summary(single)], ["route, redis cache hit", summary(cached)], ["scan in memory, one at a time", summary(scan)]]));
    say("");
    say(`scan index build: ${prepareMs.toFixed(0)} ms for ${count} records (once)`);
    say(`The first two rows run ${concurrency} requests at once and then one at a time. The scan row runs one at a time.`);
    say("The scan also builds the response page and facets. Elasticsearch times include the HTTP round trip to the container.");
    say("");
    say(`query                                         es hits scan hits  counts   first page`);
    for (const line of checks) say(line);
    say("");
    say(`agreement: ${countAgree(comparisons)} of ${benchQueries.length} queries have the same hit count, and the same first page ids when the query has no q`);
    say("For queries with q, only the hit count is compared. The order of the hits is not compared.");
  } finally {
    await services.es.indices.delete({ index, ignore_unavailable: true });
    await clearCache(services.redis).catch(() => undefined);
    await services.close();
  }
  console.log(lines.join("\n"));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "bench failed");
  process.exit(1);
});
