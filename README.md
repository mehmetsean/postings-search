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

The browser tests need Chromium from `npx playwright install`. The `e2e` script builds the app first. The dash check (`scripts/check-dashes.mjs`) reads every tracked file and every new file that git does not ignore. It fails on figure dash, en dash, em dash, horizontal bar, two-em and three-em dash, minus sign, zero-width characters (U+200B to U+200D, U+2060, U+FEFF), direction marks and controls (U+200E, U+200F, U+202A to U+202E, U+2066 to U+2069), and any character that becomes one of these after NFKC normalization. It checks file names as well as file contents, and a file that is not valid UTF-8 fails. It does not read package-lock.json, files ending in .png, .ico, .woff, .woff2, .pdf or .svgz, or directories and links to directories, but it still checks their names.

`docker-compose.yml` has Elasticsearch 8 and Redis 7 bound to 127.0.0.1 for local use. They are not used yet.

## Data

All data is synthetic and hand written. See DATA.md.

## License

All rights reserved. You may view the code and run it to evaluate it. Commercial use needs a paid license from Mehmet Tuzunkan: https://www.linkedin.com/in/mstuzunkan

Outside code contributions are not accepted. Bug reports by issue are fine. Dependencies keep their own licenses, listed in THIRD_PARTY_NOTICES.md.
