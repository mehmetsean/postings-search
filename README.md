# postings-search

A small full-stack job posting search app for learning and portfolio use. It indexes synthetic postings in Elasticsearch, answers filtered and ranked queries through `GET /api/search` and caches results in Redis. A Next.js search page and posting page sit on top of that API. On the Firebase emulators a signed-in user can save postings and searches. Firebase runs only in the local emulator. No real Firebase project is used, and nothing leaves the laptop. The first emulator start downloads the emulator file once.

Status: steps 1 to 4 of 7. Built so far: the posting type and zod validator, loaders with clean errors for a JSON fixture and a bulk NDJSON fixture of 24 synthetic postings, the Elasticsearch index mapping and a load script, the search API (parameter parsing, query builder, facets, highlights, paging, Redis cache, rate limit, error codes), the search page (results as you type, filter chips, sort, paging, loading, empty and error states, keyboard use, phone layout), the posting page at `/postings/<id>`, accounts on the Firebase Emulator Suite (sign in, saved postings, saved searches, Firestore security rules with rules tests, a server-only alerts entitlement document), and tests. Billing and the static demo are planned for later steps. See docs/spec.md for the API contract, docs/adr/0003-search-ui.md for the page design and docs/adr/0004-accounts.md for accounts.

## Quickstart

```
npm ci
npx playwright install chromium
npm run services:up
npm run load-index
npm run dev
```

In a second terminal:

```
curl 'http://127.0.0.1:3000/api/search?q=dbt&remote=remote&pageSize=2'
```

This returns `total` 2, the two postings that mention dbt, facets and highlighted text segments. Stop the services with `npm run services:down`.

`npm run services:up` starts Elasticsearch 8.15 and Redis 7 from `docker-compose.yml` on 127.0.0.1 and waits until both are healthy. It uses `docker compose` when the plugin exists and `docker-compose` otherwise. The Elasticsearch data folder is in memory, so the index is empty after a restart: run `npm run load-index` again. `ES_URL`, `REDIS_URL` and `ES_INDEX` change the addresses and the index name (defaults: `http://127.0.0.1:9200`, `redis://127.0.0.1:6379`, `postings`). `SEARCH_NOW` (a date such as `2026-11-24T00:00:00Z`) fixes the clock used only for the posted-within cutoff. It exists for the browser tests and should stay unset otherwise. `server.mjs` prints a warning on stderr when it is set.

`npm run dev` and `npm run start` run `server.mjs`, a small server around Next.js. It is required for the rate limit: it sets the `x-remote-address` header from the socket, together with a secret header made new at every start, and the route trusts the address only when the secret matches and the value is an IP address. Without `server.mjs`, or behind a reverse proxy, all callers share one rate limit bucket. The server has no real login (the sign-in page talks to local emulators only), so keep `HOST` on a loopback address (it warns otherwise).

What to click: open http://127.0.0.1:3000 and type `dbt`. After a short pause the page shows 2 postings and marks the match. Click a chip such as `Remote`, pick `Newest first` in the sort menu, or use `Next` to see page 2 of a longer result. Open a posting, then use `Back to search results` to return to the same search. The address bar holds the whole search, so reload and the back button work. Press `Escape` in the box to clear it. On a 390 pixel wide screen the filters sit behind a `Filters` button. Each of these steps is a test in `e2e/search.spec.ts` or `e2e/keyboard.spec.ts`, and each test runs at 1280 and 390 pixels wide.

## Accounts on the emulators

Accounts use only the Firebase Emulator Suite with the project id `demo-postings-search`. Firebase runs only in the local emulator. No real Firebase project is used, and no sign-up or Google login is needed. The emulators need a JDK. The CI workflow installs JDK 21 (.github/workflows/ci.yml). The first start downloads the Firestore emulator file once to the Firebase cache folder. The emulator scripts pass `--non-interactive`.

1. Start the services and load the index as in the quickstart.
2. In a second terminal run `npm run emulators`. It starts Auth on port 9099 and Firestore on port 8080, with the emulator UI off.
3. In a third terminal run `NEXT_PUBLIC_USE_EMULATORS=1 npm run dev`. Without that variable the account features are hidden and search works as before. Only `npm run dev` reads the variable when it starts. For `npm start`, set it when you run `npm run build`, because the build writes it into the pages and `npm start` ignores it.
4. Open http://127.0.0.1:3000 and click `Sign in`. Type any made-up email such as `ana@example.test` and a password of at least 6 characters, then click `Create account`. `Continue as guest` signs in without an email. Signing out as a guest loses that guest's saved items.
5. Search for `dbt`, click `Save` on a result, type a name next to `Save this search` and click that button. Click `Saved` in the bar to see both. Click `Sign out` and the `Saved` link is gone.

Ports: `npm run emulators` reads `EMU_AUTH_PORT` and `EMU_FIRESTORE_PORT` (also `EMU_HUB_PORT`, `EMU_LOGGING_PORT` and `EMU_SOCKET_PORT`). If you change the first two, start the app with `NEXT_PUBLIC_AUTH_EMULATOR_PORT` and `NEXT_PUBLIC_FIRESTORE_EMULATOR_PORT` set to the same values. `npm run test:rules` uses the `RULES_` prefix (defaults 9199 and 8180) and `npm run e2e` uses the `E2E_` prefix (defaults 9299 and 8280), so the three can run at the same time. Accounts and saved items are lost when the emulators stop. These steps are covered by `e2e/accounts.spec.ts`.

If the index does not exist the API answers 500 `internal`. Run `npm run load-index` first. The load script refuses index names that do not start with `postings`.

## Checks

`npm run check` runs lint, type check, unit tests with coverage, integration tests, the Firestore rules tests, a build with browser tests, and the dash check. It needs a JDK for the emulators. The CI workflow installs JDK 21 (.github/workflows/ci.yml). Run `npm run services:up` and `npm run load-index` first: the integration tests need the services and Docker. The check script sets `ES_URL` and `REDIS_URL` for the integration tests. Without `ES_URL` the integration tests skip with a message, so `npm run test:integration` alone reports them as skipped. The rules tests in `tests/rules` run through `npm run test:rules`, which starts the Auth and Firestore emulators with `firebase emulators:exec` and sets `FIRESTORE_EMULATOR_HOST`. Run on their own without that variable, they skip with a message. They write to the emulator only and use the project id `demo-postings-search`.

The integration tests (`tests/integration`) create their own indexes (`postings-test`, `postings-test-mixed`, `postings-test-server`), delete them at the end and use Redis database 1, which they empty. They refuse to run unless `REDIS_URL` ends in `/1`. They do not touch the `postings` index. Coverage thresholds (90 percent) apply to `src/lib` and `src/components`, except the two files that talk to Elasticsearch and Redis (`services.ts` and `load.ts`), which only the integration tests run.

The CI workflow runs the same checks, including the integration tests and the rules tests, with its own ports set through the variables above.

The browser tests need Chromium from `npx playwright install`. The `e2e` script builds the app first. Before the tests, `e2e/global-setup.ts` runs the load script against `ES_URL` (default `http://127.0.0.1:9200`) into the index `postings-e2e`, so the index holds the 24 fixture postings and the `postings` index is left alone. `npm run e2e` runs inside `firebase emulators:exec` on the `E2E_` ports and builds the app with `NEXT_PUBLIC_USE_EMULATORS` set, so the account tests in `e2e/accounts.spec.ts` have a real Auth and Firestore. The browser tests start their own server on port 3100 (`E2E_PORT` changes it) and use Redis database 2 (the `REDIS_URL` address with the database number set to 2, also when it has none), where they delete only the keys that start with `rate:` and `search:`. The tests run at 1280 and 390 pixels wide, with axe checks on the search page, the empty state, the error state, a posting page, the 404 page, the sign-in page and the Saved page. The dash check (`scripts/check-dashes.mjs`) reads every tracked file and every new file that git does not ignore. It fails on figure dash, en dash, em dash, horizontal bar, two-em and three-em dash, minus sign, zero-width characters (U+200B to U+200D, U+2060, U+FEFF), direction marks and controls (U+200E, U+200F, U+202A to U+202E, U+2066 to U+2069), and any character that becomes one of these after NFKC normalization. It checks file names as well as file contents, and a file that is not valid UTF-8 fails. It does not read package-lock.json, files ending in .png, .ico, .woff, .woff2, .pdf or .svgz, or directories and links to directories, but it still checks their names.

## Data

All data is synthetic and hand written. See DATA.md.

## License

All rights reserved. You may view the code and run it to evaluate it. Commercial use needs a paid license from Mehmet Tuzunkan: https://www.linkedin.com/in/mstuzunkan

Outside code contributions are not accepted. Bug reports by issue are fine. Dependencies keep their own licenses, listed in THIRD_PARTY_NOTICES.md.
