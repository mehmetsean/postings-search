# postings-search

A small full-stack job posting search app for learning and portfolio use. It is planned to index synthetic postings in Elasticsearch, cache results in Redis and show them in a Next.js interface.

Status: step 1 of 7, scaffold only. Built so far: the posting type and zod validator, a loader with clean errors, a JSON fixture of 24 synthetic postings, a home page that lists the first 10 titles, and tests. Search is planned to come in later steps. An NDJSON fixture is planned for step 2.

## Quickstart

```
npm ci
npx playwright install chromium
npm run check
npm run dev
```

## Checks

Checked locally with npm run check: lint, type check, unit tests with coverage, build, browser tests, dash check. CI runs the same checks on every pull request.

The browser tests need Chromium from `npx playwright install`. The `e2e` script builds the app first. The dash check scans tracked and new files, except package-lock.json and binary files, for en dash, em dash, minus sign, horizontal bar and zero-width characters.

`docker-compose.yml` has Elasticsearch 8 and Redis 7 bound to 127.0.0.1 for local use. They are not used yet.

## Data

All data is synthetic and hand written. See DATA.md.

## License

All rights reserved. You may view the code and run it to evaluate it. Commercial use needs a paid license from Mehmet Tuzunkan: https://www.linkedin.com/in/mstuzunkan

Outside code contributions are not accepted. Bug reports by issue are fine. Dependencies keep their own licenses, listed in THIRD_PARTY_NOTICES.md.
