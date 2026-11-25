# postings-search spec (v0.1)

Status: not built yet. Everything below describes planned behavior.

## Problem

postings-search is planned to be one small full-stack job posting search app for learning and portfolio use. It is planned to index synthetic postings in Elasticsearch, answer filtered and ranked queries through one API route, cache results in Redis, and show them in a Next.js interface. Check: `make all` is planned to end with a pass count, and `scripts/bench.ts` is planned to print the latency numbers quoted in the README.

## User and reader

- Reader: an engineer who reads the README, runs the demo and skims the tests.
- User: a person who wants to try search, filters, saved items and alerts on a laptop with no accounts.
- Not the user: anyone who needs live postings, real payments or a hosted service.

## MVP scope (v0.1)

- Stack: Next.js App Router, TypeScript strict, ESLint, Vitest, fast-check, Playwright with axe, plain CSS design tokens, zod.
- Prerequisites: Node, Docker (any local engine), and a JDK for the Firebase emulator.
- Data: synthetic postings only. One TypeScript type `Posting` with a zod validator is planned to be the only definition of the shape. Fields: id, title, company, location, remote policy, seniority, salary min, salary max, currency, skills list, years of experience, posted date, source, url, description. The zod schema is planned to mirror the shared posting schema of the generator repo; a test is planned to compare keys, enums and nullability to it. The repo is planned to keep a copy at `data/schema/posting.schema.json`. The schema uses snake_case names; the response mapper is planned to turn them into camelCase and to rename `remote_policy` to `remote`. When the real export is first loaded, DATA.md is planned to record the generator commit and a check command that compares the repo copy of the schema with the generator file at that commit.
- Input formats: the loader is planned to read the generator's Elasticsearch bulk NDJSON export (pairs of an action line and a document line; the app's own index name wins over the one in the action line). The static demo is planned to read the generator's small static JSON export. A small hand-written fixture is planned to exist in both formats until the real exports exist.
- Search: full text over title, skills and description; filters for remote policy, seniority, location, skills, salary range and posted date; facet counts; highlighted snippets; paging.
- Local services: Elasticsearch and Redis in docker compose. Firebase Auth and Firestore in the Emulator Suite with project id `demo-postings-search`. No accounts and no calls to outside services.
- Accounts: sign in on the emulator, saved postings, saved searches. Firestore security rules are planned to let only the webhook path, through the Admin SDK, write the entitlement flag. Rules tests are planned to use @firebase/rules-unit-testing on the emulator.
- Alerts plan: a checkout flow against stripe-mock. Payloads are planned to be hand-written synthetic events in Stripe's event shape, signed with a local test secret. No Stripe CLI and no Stripe account. The webhook is planned to verify the signature and set an entitlement flag.
- Static demo: a separate static build mode, planned for GitHub Pages, searched in the browser.
- Resume matching (optional, last step): a text resume parsed in the browser, ranked postings with the reasons shown.

## Non-goals

- Live fetching or any real posting text.
- Real payments, real email delivery, hosted deployment.
- Crawling, deduplication or LLM extraction (the generator repo owns data work).
- Multi-tenant features, an admin area, internationalization.
- Any claim about users, production use or scale.

## Options

- Search engine: Elasticsearch is planned for the server mode because the project goal includes running it as a service. Postgres full-text is an option that is planned to be left out, to keep one search service. A browser-only index is planned for the static mode only, because it has no server boundary to show.
- Cache: with a cache, the app is planned to have a second service to run and test; without it the route is simpler. Chosen: cache, with the benchmark planned to print both cases so the cost is visible.
- Baseline: a linear scan of the records in memory is planned to be the reference for hit sets and timing. It is O(n) per query for n records.

## Architecture

Data flow:

1. The loader is planned to read the bulk NDJSON file, validate every document with zod, and index it into Elasticsearch.
2. The browser is planned to send `GET /api/search` with query parameters.
3. The route is planned to validate and normalize the parameters, then build the Elasticsearch query with one pure function.
4. The route is planned to look up the normalized key in Redis first, and store the response with a short expiry on a miss.
5. The route is planned to return JSON, and the UI is planned to render results, facets and highlights.

```mermaid
flowchart LR
  F[Bulk NDJSON file] --> L[Loader and validator]
  L --> ES[(Elasticsearch)]
  B[Browser UI] --> A[GET /api/search]
  A --> V[Validate and normalize]
  V --> R[(Redis cache and rate limit)]
  R -->|miss| Q[Query builder]
  Q --> ES
  A --> B
  B --> FA[Firebase emulator: saved items]
  B --> ST[stripe-mock checkout]
  ST --> W[Webhook, Admin SDK]
  W --> FA
```

Module boundaries: `lib/posting` (type, validator), `lib/filter` (pure filter logic shared by server and static modes), `lib/query` (query builder), `lib/search` (Elasticsearch client), `lib/cache` (Redis), `lib/validate` (parameters), `app/api` (routes only), `app/(ui)` (pages).

## API contract: GET /api/search

Parameters (all optional, repeated keys not allowed):

| name | type | rule |
| --- | --- | --- |
| q | string | trimmed, 0 to 200 characters |
| remote | string | one of `onsite`, `hybrid`, `remote` |
| seniority | string | one of `intern`, `junior`, `mid`, `senior`, `staff`, `lead` |
| location | string | 1 to 80 characters |
| skills | string | comma list, at most 10 items, each 1 to 40 characters |
| salaryMin | integer | 0 to 10000000, USD per year |
| salaryMax | integer | 0 to 10000000, not below salaryMin |
| postedWithin | integer | days, 1 to 365 |
| page | integer | 1 to 100, default 1 |
| pageSize | integer | 1 to 50, default 20 |
| sort | string | `relevance` (default) or `date`; ties are broken by id ascending |

Filter rules: the salary filter is planned to match a posting when its range overlaps the requested range (USD postings only; postings in other currencies or with a null salary never match a salary filter, and a test is planned for each), with both edges tested. Responses are planned to show salary fields as null when the posting has none. `postedWithin` is planned to use an injected clock, pinned in tests.

Normalization: defaults filled, `q` trimmed, skills lowercased, deduplicated and sorted. The cache key is planned to be built from the normalized parameters only.

Limits: `page * pageSize` is at most 1000. The rate limit is planned to be 60 requests per 60 seconds per remote address (not a request header a client can set), counted in Redis, and to fail open when Redis is down. The route is planned to ignore request bodies.

Response 200:

```json
{
  "total": 0,
  "page": 1,
  "pageSize": 20,
  "tookMs": 0,
  "cached": false,
  "hits": [
    { "id": "", "title": "", "company": "", "location": "", "remote": "remote",
      "seniority": "senior", "salaryMin": 0, "salaryMax": 0, "currency": "USD",
      "skills": [], "postedDate": "", "highlights": { "title": [], "description": [] } }
  ],
  "facets": { "remote": [{ "value": "", "count": 0 }], "seniority": [], "skills": [] }
}
```

Highlights are planned to use fixed pre and post tags, with the text escaped, and the UI is planned to render them as text segments, never as HTML.

Errors, always `{ "error": { "code": "", "message": "", "field": "" } }`:

- 400 `invalid_param`: unknown key, wrong type, out of range, repeated key, salaryMax below salaryMin. `field` names the parameter.
- 429 `rate_limited`: with a `Retry-After` header in seconds.
- 503 `search_unavailable`: Elasticsearch cannot be reached. A Redis failure is planned to skip the cache and answer.
- 500 `internal`: anything else, with no stack trace in the body.

## Test plan

- Unit (Vitest): validator, parameter parser, normalization, query builder, response mapper, entitlement logic, highlight escaping (a description holding a script tag is planned to come out as text), rate limit window boundary with a fake clock.
- Loader (Vitest): bad JSON line, odd count of action and document lines, duplicate ids, non-UTF-8 input, each with its own clean error and test, plus one fast-check test that random input either loads or gives a clean error.
- Property-based (fast-check): the parameter parser never throws and returns a valid object or a field error; permuted parameter order and skill order give the same cache key; every valid object gives a query with only allowed clauses; the validator rejects every record with one field removed or retyped.
- Integration (Vitest against real Elasticsearch and Redis in Docker): each filter, a posting with a mixed-case skill is found by the lowercase filter value, facets add up to the hit total for a single-valued field, paging has no gaps or repeats, cache hit on a repeat, the 61st request is limited, Redis down fails open, Elasticsearch down gives 503. Each test asserts a hit count above zero where hits are expected, with values derived by hand from the fixture.
- Rules: Firestore rules tests on the emulator for the entitlement flag.
- Browser (Playwright with axe): desktop and phone widths, results as you type, filter chips, keyboard use, loading, empty and error states, zero axe violations on each page.
- Static mode: a test is planned to check that static and server modes give the same hit sets for filter-only queries.
- The loader is also planned to be run once against the real generator export when it exists.

## Benchmark plan

A seeded TypeScript generator in `scripts/` is planned to make 100,000 records. `scripts/bench.ts` is planned to load them into a throwaway Elasticsearch volume outside the repo, delete the volume after the run, run a fixed set of 20 queries at fixed concurrency, and print p50 and p95 latency with and without the Redis cache. It is also planned to print whether the hit counts of Elasticsearch and the scan agree on each of the 20 queries. The normal dev index is planned to hold only the demo set. The baseline is planned to be a linear scan of the same records in memory with the same filters and no ranking. The README is planned to quote only numbers the script prints, say they come from one Mac, and say the scan may be quicker at this size.

## Demo plan

The static mode is planned to be a separate build that reuses `lib/filter` and searches a small prebuilt JSON index (a few thousand synthetic postings) in the browser with no server. The page is planned to say it is a reduced mode. Two PNG screenshots are planned, taken with Playwright.

## Limits

- Synthetic data only: ranking quality on real postings is not measured.
- Relevance is planned to be default Elasticsearch text scoring plus filters. No learning to rank.
- The alerts plan is planned to cover checkout and entitlement only. No alert emails are planned.
- Resume matching is planned to use keyword and skill overlap with listed reasons, with a hit rate planned to be measured on labeled synthetic data. It is not a hiring decision tool.
- Latency numbers are planned to describe one Mac with one index size.

## Build plan (v0.1)

Steps 1 to 3 are planned to form a walking skeleton that runs end to end. Every step is planned to update the README status line. From step 1 the README is planned to say which checks ran locally and that CI on hosted runners starts when the repo is public.

1. Scaffold: Next.js, TypeScript strict, lint, Vitest, Playwright, design tokens, docker compose for Elasticsearch and Redis, the posting type with validator and fixture in both formats, CI workflow.
2. Search API route: index mapping (a lowercase normalizer on the skills keyword field), loader, query with filters, facets, highlighting and paging, validation, Redis cache, rate limit, integration tests in Docker.
3. Search UI: results as you type, filter chips, posting page, loading, empty and error states, keyboard use, phone layout, axe checks.
4. Accounts: Firebase emulator, saved postings and saved searches, rules tests.
5. Billing: alerts plan, Stripe Checkout through stripe-mock, signed webhook sets the entitlement.
6. Static demo mode, screenshots, load test numbers, README.
7. Optional: resume matching, parsed in the browser, ranked matches with reasons.

## License

All rights reserved. You may view the code and run it to evaluate it. Commercial use needs a paid license from Mehmet Tuzunkan: https://www.linkedin.com/in/mstuzunkan

Outside code contributions are not accepted. Bug reports by issue are fine. Dependencies keep their own licenses, listed in THIRD_PARTY_NOTICES.md.

## Liability

Learning and portfolio software, provided as is. It is not a hiring, legal or employment advice tool, and it makes no guarantee about the accuracy of any ranking or match. All postings in the demo are synthetic.
