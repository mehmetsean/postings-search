# ADR 0001: Stack

## Problem

The app needs a web UI, an API route, typed data and tests that one person can explain end to end.

## Options

- Next.js App Router with TypeScript strict: one project for pages and API routes, server rendering from the fixture.
- A separate Node API plus a single page app: two projects to build and run.
- A UI component library for styling: faster first screens, but more code to explain.

Test tools considered: Vitest with fast-check for unit and property tests, Playwright with axe for browser and accessibility checks.

## Choice

- Next.js App Router, TypeScript with strict and noUncheckedIndexedAccess, ESLint with the Next config.
- Vitest, fast-check, Playwright and axe.
- Plain CSS tokens in src/app/tokens.css instead of a UI library, so each part of the styling can be explained.
- zod for the posting schema, with data/schema/posting.schema.json as the shared record shape. A test compares the two.

## Consequences

- The posting schema is the only definition of the record shape. The loader is planned to switch to the real generator export without a code change.
- Search, cache and the API route are planned for later steps.
