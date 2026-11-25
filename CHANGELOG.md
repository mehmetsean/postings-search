# Changelog

## Unreleased

- Scaffold: Next.js app, posting schema and loader, fixture of 24 synthetic postings, tests, CI workflow.
- Search API: GET /api/search with filters, facets, highlights, paging, Redis cache and rate limit; index mapping and load script; NDJSON fixture and loader; integration tests against Elasticsearch and Redis.
- Search UI: search page with results as you type, filter chips, sort and paging, a posting page, loading, empty and error states, keyboard and phone support, get by id lookup, browser and axe tests. A zero-width-only q counts as empty. The page lowercases q in the address bar, as the API does.
- Accounts: Firebase Auth and Firestore on the Emulator Suite only (project id demo-postings-search). Sign in with email and password or as a guest, saved postings, saved searches (20 per user), a Saved page, Firestore rules with tests, a server-only alerts entitlement document, ports from environment variables, rules tests and browser tests in the check and CI. After a failed search the filter chips show no counts. Unknown paths give a generic Page not found 404. `@grpc/grpc-js` is pinned to a fixed version with `overrides`.
- Billing: an alerts page, checkout through stripe-mock, a signed webhook that sets the entitlement with event id idempotency, synthetic Stripe-shaped events, a send-event script, and tests on stripe-mock and the emulators.
