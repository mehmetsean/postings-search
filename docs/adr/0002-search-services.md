# ADR 0002: Search services

## Problem

The search route needs an Elasticsearch client, a Redis client, a source for the caller address and a rule for what happens when a service is down.

## Constraints

- Elasticsearch server 8.15 (pinned by digest in docker-compose.yml).
- A Redis failure must not break search: the cache is skipped and the rate limit lets the request through.
- The rate limit must use the address of the connection, not a header the caller can set.
- Few moving parts, each explainable in a short answer.

## Options

Elasticsearch client:

- `@elastic/elasticsearch` 8.15.3, the 8.x client from Elastic, same major version as the server.
- Plain `fetch` calls to the REST API: no dependency, but request building, retries and error types are written by hand.

Redis client:

- `ioredis` 6.1.0. Its options include `lazyConnect`, `commandTimeout` and `maxRetriesPerRequest` (see `node_modules/ioredis/built/redis/RedisOptions.d.ts` in ioredis 6.1.0), which are the knobs needed to fail fast.
- `redis` (node-redis): another client for the same server. Not tried here.

Caller address:

- Read `x-forwarded-for`: any caller can set it, so one caller can use many rate limit buckets. Rejected.
- Next.js route handlers do not expose the socket address (in next 16.4.6, `node_modules/next/dist/server/base-server.js` only fills in `x-forwarded-for` when the caller did not send one).
- A small custom server (`server.mjs`) that overwrites `x-remote-address` with the socket address on every request, and adds `x-remote-secret`, a new random value made at every start (`REMOTE_SECRET`, never read from the environment). The route trusts the address only when the secret matches, so a client of a plain `next start` cannot pick its own address. Chosen.

## Choice

- `@elastic/elasticsearch` 8.15.3 with `maxRetries` 0, a 3 second request timeout and a 2 second search timeout in the query body. Each Redis call has a 0.5 second timeout.
- `ioredis` with `lazyConnect`, a 500 ms connect and command timeout, and one retry per request. Only the first call waits for the connect. After that, a Redis call fails at once when the client is not ready, and ioredis reconnects in the background every 2 seconds, so a Redis outage adds under 200 ms per request (an integration test checks this). Every Redis call is wrapped in a try block in the cache and rate limit code, so a failure skips the cache. The rate limit fails open: when Redis is down, no request is limited.
- `server.mjs` starts Next.js and sets `x-remote-address`. `npm run dev` and `npm run start` use it. The route accepts the address only when the secret header matches `REMOTE_SECRET` (compared in constant time) and the value is an IP address (`net.isIP`). Anything else, or no header, counts as `unknown`, so those callers share one bucket.
- Connection errors, timeouts and 502, 503, 504 answers from Elasticsearch become the 503 `search_unavailable` answer. Other errors become 500 `internal` with no detail in the body.
- The cache expires after 30 seconds. A longer expiry means staler results after a reload of the index; a shorter one means fewer hits.
- A fixed window counter in Redis (`INCR` plus `EXPIRE ... NX` in one transaction). A caller can send up to twice the limit across a window boundary. A sliding window avoids that and is not built.

## Consequences

- `server.mjs` is outside the Next.js defaults. Hosting that runs `next start` itself, or a reverse proxy in front of `server.mjs`, puts all callers in one bucket (the proxy address). The integration test `tests/integration/server.test.ts` checks the limit with spoofed headers against the real server.
- The 503, fail open and cache hit behavior are checked by `tests/integration/search.test.ts` against real services.
- The Redis and Elasticsearch calls sit in `src/lib/search/services.ts`. All other search code takes them as plain functions, so unit tests use fakes.
- The CI job uses fixed host ports and a fixed compose project name, and runs `services down` before `up` to clear containers left by a killed run.
