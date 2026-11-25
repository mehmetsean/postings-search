# Changelog

## Unreleased

- Scaffold: Next.js app, posting schema and loader, fixture of 24 synthetic postings, tests, CI workflow.
- Search API: GET /api/search with filters, facets, highlights, paging, Redis cache and rate limit; index mapping and load script; NDJSON fixture and loader; integration tests against Elasticsearch and Redis.
- Search UI: search page with results as you type, filter chips, sort and paging, a posting page, loading, empty and error states, keyboard and phone support, get by id lookup, browser and axe tests. A zero-width-only q counts as empty. The page lowercases q in the address bar, as the API does.
- Accounts: Firebase Auth and Firestore on the Emulator Suite only (project id demo-postings-search). Sign in with email and password or as a guest, saved postings, saved searches (20 per user), a Saved page, Firestore rules with tests, a server-only alerts entitlement document, ports from environment variables, rules tests and browser tests in the check and CI. After a failed search the filter chips show no counts. Unknown paths give a generic Page not found 404. `@grpc/grpc-js` is pinned to a fixed version with `overrides`.
- Billing: an alerts page, checkout through stripe-mock, a signed webhook that sets the entitlement with event id idempotency, synthetic Stripe-shaped events, a send-event script, and tests on stripe-mock and the emulators.
- Static demo: a separate build (`npm run build:static`) that searches a prebuilt JSON file of 2500 synthetic postings in the browser through `src/lib/filter`, a local server for it (`npm run serve:static`), browser tests (`npm run e2e:static`) and two PNG screenshots. The pure filter is compared with Elasticsearch for filter-only queries in an integration test. A seeded generator (`npm run generate`) makes the demo set and larger sets.
- Benchmark: `npm run bench` loads 100,000 generated records into a throwaway index, runs 20 fixed queries through the route logic with and without the cache, times a linear scan and compares hit counts. One saved run is in `docs/bench/`.
- Fixes: a webhook body that is too large answers 413 at once even if the stream never finishes its cancel. `npm run send-event` prints one plain line for a bad address or a refused connection and exits 1, and exits 1 when the answer is `ignored`. The Search button no longer wraps.
