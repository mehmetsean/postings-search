# ADR 0006: Static demo and benchmark

## Problem

A reader should be able to try the search without Docker, and the README needs latency numbers that anyone can reproduce. That asks for two things: a build that runs the search in the browser, and a script that measures the server route against a plain scan of the same records.

## Constraints

- The static build must search real postings in the browser, say plainly that it is a reduced mode, and send nothing to any server or other host.
- It must reuse the search page components, so the page is not written twice.
- The filter rules must be the ones the API uses. Where they cannot be the same (ranking, word splitting), the difference is written down.
- One Next.js app builds both modes, and the normal build and its tests stay as they are.
- Data is synthetic. The committed demo set stays small, and the 100,000 record set is never committed.
- The benchmark runs once on one Mac, writes its output to a text file, and the README quotes only numbers from that file.
- The static build is served by GitHub Pages under `/postings-search` and deployed from main by `.github/workflows/pages.yml`.

## Options

Where the search runs in static mode:

- A hosted Elasticsearch behind the page: needs a server, which the non-goals leave out.
- Canned answers from a fake API: shows the layout but not a search. Not chosen.
- A client-side search library: a new dependency and a second ranking to explain. Not tried.
- A small pure function in `lib/filter` over a prebuilt JSON file, shared with the benchmark scan. Chosen. It has no dependency, and the same function is the reference for the server in the filter-only integration test.

How one repository builds two modes:

- A second app folder or package: copies the page components. Not chosen.
- A build script that moves the server only routes away before `next build`: it edits the working tree and can leave it changed after a failed build. Not chosen.
- `pageExtensions: ["static.tsx"]` when `STATIC_DEMO=1`: only `layout.static.tsx`, `page.static.tsx` and `not-found.static.tsx` count as pages, so the API routes, the posting page and the account pages are left out of the build. The normal build ignores those three files. Chosen.

Navigation in the exported page:

- `router.push` and `next/link`: not used in static mode, because a click on Next must keep the focus on the status line and the page must not reload (`e2e-static/static.spec.ts` checks the focus).
- `window.history.pushState` and `replaceState`: the Next.js guide says they are integrated into the router, so `useSearchParams` updates (https://nextjs.org/docs/app/guides/single-page-applications). The static page uses them through a `historyNav` flag on `SearchApp`, and Previous, Next and Go to page 1 are plain anchors that call `pushState`. Chosen. `e2e-static/static.spec.ts` checks that the focus stays on the status line after Next and that Back returns to the earlier page.

Ranking in static mode:

- Port the Elasticsearch scoring: not needed to show the filters, so it is left out.
- A weighted word count: title 3, skills 2, description 1, the best single field wins, ties by id. Chosen. It does not match Elasticsearch scoring, so the order of results for a text query can differ. Hit sets for text queries are compared on a sample of words in `tests/integration/filter.test.ts`, and the order is compared only for queries without text, where every score is equal.

Word splitting:

- A regular expression that keeps letters, digits and underscore together and joins them across a dot or apostrophe. It is not a port of the Elasticsearch tokenizer. `tests/integration/filter.test.ts` compares it with the `_analyze` answer of the standard analyzer for eight sample strings. Other text can split differently.

Benchmark baseline:

- Compare the route with nothing: gives numbers with no reference.
- Compare with a linear scan of the same records in memory, using the same `lib/filter`: a simple reference for hit counts and time. Chosen. The scan does not model a real in-memory index, so it says nothing about other engines.

## Choice

- `lib/filter` has `words` (splitting), `filter` (`prepare` builds the per record word counts once, `runFilter` does one pass over the records), `highlight` (text segments), `respond` (the answer in the API shape) and `static` (a `fetch` replacement for the search page that loads the JSON once, answers 400 for a bad parameter with the same parser as the API, and 503 when the file cannot be loaded).
- `runFilter` applies the same rules as the API: every q word in one field, every location word, every listed skill, the salary overlap with USD and null rules, posted within with an injected clock, sort with id as the tie break, paging, and facets that ignore their own filter. The remote facet ignores `remote`, the seniority facet ignores `seniority` and the skills facet applies every filter. Facet values are ordered by count, then by value, which is how the integration test compares them.
- The clock in static mode is the newest posted date in the file, so the posted-within chips keep working as the page ages.
- Highlights are lists of `{ text, mark }` segments, the same shape as the API answer, so the page renders marks as `mark` elements made from text and never as HTML (`e2e-static/static.spec.ts` serves a posting with markup in its title and checks that no element is created).
- `scripts/generate.ts` writes JSON and NDJSON from a seed with a small random generator, and every record passes the zod validator (`src/lib/generate/generate.test.ts`). `data/demo/postings.json` holds 2500 records made with seed 2026 and is the only generated file in the repository. `npm run generate` documents the command.
- `scripts/build-static.mjs` runs the export and copies the demo file into the output folder. `scripts/serve-static.mjs` serves that folder under the base path for the browser tests and for the README steps.
- `scripts/bench.ts` generates 100,000 records into the folder named by `BENCH_DIR`, loads them into the index `postings-bench` on the local Elasticsearch, runs the 20 queries in `src/lib/bench/bench.ts` through `handleSearch` with and without the Redis cache, times the scan, compares hit counts, deletes the index and the cache keys it made, and prints the report that is saved in `docs/bench/`.

## Complexity

- Building the per record word counts is O(T) for T tokens in all records, once.
- One query is O(n * w) for n records and w words in the query and the filters: each record costs a constant number of set and map lookups per word, plus the skill facet count of a few skills per matching record. Sorting the m matches is O(m log m), and the facet lists are cut with a sort over the distinct values. The scan has no index, so n is the whole data set for every query, including a query that matches one record.
- Memory is one map per text field and one set per record, so it grows with T.

## Consequences

- The static mode is a reduced mode. It has no accounts, no saved items, no alerts and no posting pages, and the page says so.
- The order of results for text queries can differ from the server. The order for queries without text is the same, and the integration test compares it.
- The benchmark numbers come from one run on one Mac with one Elasticsearch container. They are not a promise for other machines, and the scan and the route are not measured under the same concurrency: the file says which rows run one at a time.
- The benchmark compares hit counts for all 20 queries and first page ids for the queries without text. For queries with text it does not compare the order.
- `npm run e2e:static` rebuilds the export into `out/`. `out/` is ignored by git and by the dash check.
- The demo file is 1.2 MB. It is fetched once per page load.
