# postings-search in two minutes

## What it does

A small full-stack job posting search app, built for learning and portfolio use. It indexes synthetic postings in Elasticsearch, answers filtered and ranked queries through one API route (`GET /api/search`) and caches results in Redis. A Next.js search page and posting page sit on top of that route. On the local Firebase emulators a user can sign in, save postings and searches, and turn on an alerts plan through a checkout against stripe-mock. Nothing talks to a real Firebase project or a real Stripe account.

There is also a static demo that needs no services at all: it searches a file of 2500 synthetic postings in the browser, and has a "Match my resume" page that ranks postings against pasted text with plain keyword rules.

## How it works

- `src/lib/search`: query building, the route handler, the Redis cache and a rate limit keyed on the client address set by `server.mjs`.
- `src/lib/filter`: the same filter rules in plain TypeScript, used by the static demo and the benchmark scan. An integration test checks that it gives the same totals, order and facets as Elasticsearch on random filter queries.
- `src/lib/accounts` and `firestore.rules`: saved items per user, and an entitlement document that only the server can write.
- `src/lib/billing`: checkout and a signed webhook with event id idempotency.
- `src/lib/match`: the resume matcher and its evaluation on synthetic resumes.

## Run it

Needs Node 24 (the `engines` field). The quickest look is the static demo:

```
npm ci
npm run build:static
npm run serve:static
```

Then open http://127.0.0.1:3200/postings-search/ and type `dbt`. The full app needs Docker (Elasticsearch, Redis, stripe-mock) and a JDK 21 for the emulators; the steps are in the README Quickstart.

Checks: `npm run lint`, `npm run typecheck` and `npm run test` (unit tests with a 90 percent coverage floor) run without any service. `npm run check` adds the integration, rules, browser and static browser tests.

## What it shows

- One posting shape (zod) shared by the loader, the route and the static demo, with a test against the JSON schema copy in `data/schema`.
- The static filter and Elasticsearch agree, checked by a property test with fast-check.
- Accessibility checks with axe in the browser tests, at desktop and phone widths.
- Numbers tied to files: the README quotes a saved benchmark run (`docs/bench/2026-11-24.txt`) and a saved match evaluation (`docs/eval/match.txt`), and tests check that the README matches those files and that the evaluation file is what the code prints. In that evaluation the matcher finds the source posting in the top 10 for 0.239 of 500 synthetic resumes, against 0.144 for a skills-only baseline. Synthetic data only, so this says nothing about real resumes.

Design notes are in `docs/spec.md` and the 7 decision records in `docs/adr`.
