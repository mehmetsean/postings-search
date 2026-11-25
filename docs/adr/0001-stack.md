# ADR 0001: Stack

## Problem

The app needs a web UI, an API route, typed data and tests that one person can explain end to end.

## Options

- Next.js App Router with TypeScript strict: one project for pages and API routes, server rendering from the fixture.
- A separate Node API plus a single page app: the API and the pages are split into separate parts.
- A UI component library for styling: less styling code to write, more library code to explain.

Test tools considered: Vitest with fast-check for unit and property tests, Playwright with axe for browser and accessibility checks.

## Choice

- Next.js App Router, TypeScript with strict and noUncheckedIndexedAccess, ESLint with the Next config.
- Vitest, fast-check, Playwright and axe.
- Plain CSS tokens in src/app/design.css instead of a UI library, so each part of the styling can be explained.
- zod for the posting schema. The zod schema and data/schema/posting.schema.json are the two definitions of the record shape. A test compares them.

## Consequences

- Two definitions of the record shape exist, and the comparison test is the check that they agree. Loading a real generator export is planned to be tried in a later step.
- The search route, the Elasticsearch index and the Redis cache are described in docs/adr/0002-search-services.md. The search page is described in docs/adr/0003-search-ui.md.
