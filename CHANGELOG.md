# Changelog

## Unreleased

- Scaffold: Next.js app, posting schema and loader, fixture of 24 synthetic postings, tests, CI workflow.
- Search API: GET /api/search with filters, facets, highlights, paging, Redis cache and rate limit; index mapping and load script; NDJSON fixture and loader; integration tests against Elasticsearch and Redis.
- Search UI: search page with results as you type, filter chips, sort and paging, a posting page, loading, empty and error states, keyboard and phone support, get by id lookup, browser and axe tests. A zero-width-only q counts as empty. The page lowercases q in the address bar, as the API does.
