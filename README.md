# postings-search

A small full-stack job posting search app for learning and portfolio use. It is planned to index synthetic postings in Elasticsearch, cache results in Redis and show them in a Next.js interface.

Status: step 1 of 7, scaffold only. Built so far: the posting type and zod validator, a loader with clean errors, a fixture of 24 synthetic postings, a home page that lists the first 10 titles, tests and CI. Search is planned to come in later steps.

## Quickstart

```
npm ci
npm run check
npm run dev
```

## Checks

`npm run check` runs these in order:

1. `npm run lint`: ESLint with the Next config.
2. `npm run typecheck`: `tsc --noEmit` with strict mode.
3. `npm run test`: Vitest with coverage, 90 percent thresholds on `src/lib`.
4. `npm run build`: Next.js production build.
5. `npm run e2e`: Playwright smoke test with axe at 1280 and 390 pixel widths. Run `npx playwright install chromium` once if the browser is missing.
6. `npm run dashes`: fails on en and em dash characters in tracked files.

`docker-compose.yml` has Elasticsearch 8 and Redis 7 bound to 127.0.0.1 for local use. They are not used yet.

## Data

All data is synthetic and hand written. See DATA.md.

## CI

CI runs on a self-hosted runner while the repository is private. It is planned to switch to hosted runners when the repository is public.

## License

All rights reserved. You may view the code and run it to evaluate it. Commercial use needs a paid license from Mehmet Tuzunkan: https://www.linkedin.com/in/mstuzunkan

Outside code contributions are not accepted. Bug reports by issue are fine. Dependencies keep their own licenses, listed in THIRD_PARTY_NOTICES.md.
