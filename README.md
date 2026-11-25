# postings-search

![Search results for dbt among lead postings in the static demo, desktop layout](docs/screenshots/static-demo-desktop.png)

A small full-stack job posting search app for learning and portfolio use. It indexes synthetic postings in Elasticsearch, answers filtered and ranked queries through `GET /api/search` and caches results in Redis. A Next.js search page and posting page sit on top of that API. On the Firebase emulators a signed-in user can save postings and searches and switch on an alerts plan through a checkout against stripe-mock. Firebase runs only in the local emulator. No real Firebase project is used, and nothing leaves the laptop. The first emulator start downloads the emulator file once.

Status: steps 1 to 7 of 7. Built so far: the posting type and zod validator, loaders with clean errors for a JSON fixture and a bulk NDJSON fixture of 24 synthetic postings, the Elasticsearch index mapping and a load script, the search API (parameter parsing, query builder, facets, highlights, paging, Redis cache, rate limit, error codes), the search page (results as you type, filter chips, sort, paging, loading, empty and error states, keyboard use, phone layout), the posting page at `/postings/<id>`, accounts on the Firebase Emulator Suite (sign in, saved postings, saved searches, Firestore security rules with rules tests, a server-only alerts entitlement document), billing (an alerts page, checkout through stripe-mock, a signed webhook that sets the entitlement, event id idempotency), the pure filter logic in `src/lib/filter`, a seeded generator of synthetic postings, a static demo build that searches a prebuilt JSON file in the browser, a benchmark script with its saved output, resume matching in the static build (a page that parses a pasted resume in the browser and ranks the demo postings with reasons, and a script that measures its hit rate on synthetic resumes), and tests. See docs/spec.md for the API contract, docs/adr/0003-search-ui.md for the page design, docs/adr/0004-accounts.md for accounts, docs/adr/0005-billing.md for billing and docs/adr/0006-static-demo-and-benchmark.md for the static demo and the benchmark, and docs/adr/0007-resume-matching.md for resume matching.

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

`npm run services:up` starts Elasticsearch 8.15, Redis 7 and stripe-mock 0.206 from `docker-compose.yml` on 127.0.0.1 and waits until the containers are up (stripe-mock has no health check). `STRIPE_MOCK_PORT` changes the stripe-mock port (default 12111). It uses `docker compose` when the plugin exists and `docker-compose` otherwise. The Elasticsearch data folder is in memory, so the index is empty after a restart: run `npm run load-index` again. `ES_URL`, `REDIS_URL` and `ES_INDEX` change the addresses and the index name (defaults: `http://127.0.0.1:9200`, `redis://127.0.0.1:6379`, `postings`). `SEARCH_NOW` (a date such as `2026-11-24T00:00:00Z`) fixes the clock used only for the posted-within cutoff. It exists for the browser tests and should stay unset otherwise. `server.mjs` prints a warning on stderr when it is set.

`npm run dev` and `npm run start` run `server.mjs`, a small server around Next.js. It is required for the rate limit: it sets the `x-remote-address` header from the socket, together with a secret header made new at every start, and the route trusts the address only when the secret matches and the value is an IP address. Without `server.mjs`, or behind a reverse proxy, all callers share one rate limit bucket. The server has no real login (the sign-in page talks to local emulators only), so keep `HOST` on a loopback address (it warns otherwise).

What to click: open http://127.0.0.1:3000 and type `dbt`. After a short pause the page shows 2 postings and marks the match. Click a chip such as `Remote`, pick `Newest first` in the sort menu, or use `Next` to see page 2 of a longer result. Open a posting, then use `Back to search results` to return to the same search. The address bar holds the whole search, so reload and the back button work. Press `Escape` in the box to clear it. On a 390 pixel wide screen the filters sit behind a `Filters` button. Each of these steps is a test in `e2e/search.spec.ts` or `e2e/keyboard.spec.ts`, and each test runs at 1280 and 390 pixels wide.

## Static demo

The static demo is a reduced mode. It searches a prebuilt file of 2500 synthetic postings (`data/demo/postings.json`) in the browser, with no Elasticsearch, no Redis, no accounts, no saved items, no alerts and no posting pages. The page says so. Ranking is a weighted word count, not Elasticsearch scoring, so the order of text results can differ from the server. The browser sends no request to the search route or to any other host (`e2e-static/static.spec.ts`).

1. Run `npm ci` and `npx playwright install chromium` once.
2. Run `npm run build:static`. It writes the site into the `out` folder and copies the demo file there.
3. Run `npm run serve:static`.
4. Open http://127.0.0.1:3200/postings-search/ and type `dbt`.

`STATIC_PORT` changes the port and `STATIC_BASE_PATH` changes the base path (default `/postings-search`, which is also what the build uses). GitHub Pages is not turned on for this repository, so there is no public demo address yet. `npm run e2e:static` builds the site, serves it and runs the browser tests at 1280 and 390 pixels: counts checked against a plain scan of the file, remote chips, sort and paging with focus on the status line, reload and the back button, markup in a title shown as text, an error with Try again when the file is missing, axe, no horizontal scroll, Tab through every control with the 3 pixel focus ring, and the not found page. The tests serve the site on port 3201 (`E2E_STATIC_PORT` changes it).

![The same search on a 390 pixel wide screen, with the filters behind a button](docs/screenshots/static-demo-phone.png)

The demo file comes from the generator: `npm run generate -- --count 2500 --seed 2026 --out data/demo --format json` writes the same file again (`src/lib/generate/generate.test.ts` checks that a seed gives the same records and that every record passes the posting validator). The same generator makes other sizes, for example `--count 100000 --out <folder>`, and writes bulk NDJSON when the format is `ndjson` or `both`. Only the 2500 record JSON file is stored in the repository: the generator refuses to write more than 5000 records into a folder inside the repository (`checkOutside`, tested in `src/lib/generate/generate.test.ts`). `src/lib/generate/generate.test.ts` also checks that the stored file is what the seed gives.

The filter rules live in `src/lib/filter` and have two users: the static build and the benchmark scan. `tests/integration/filter.test.ts` runs filter-only queries (remote, seniority, location, skills, salary, posted within, sort, paging) on random parameters against the real Elasticsearch index with the 24 fixture postings and 300 generated ones, and expects the same total, the same hits in the same order and the same facets. These integration tests need `ES_URL` (set by `npm run check`). The test uses 60 random queries, prints the fast-check seed when it fails, and `FC_SEED=<number>` repeats a run with that seed. It also compares hit sets for eleven text queries, and checks the word splitter against the standard analyzer of Elasticsearch for eight sample strings. Property tests on the pure code are in `src/lib/filter/properties.test.ts`.

## Match my resume

The static demo has a second page, `match/`, linked from the search page as `Match my resume`. It is keyword matching and not a hiring decision tool. The server build does not have this page.

1. Build and serve the static demo as in the steps above.
2. Open http://127.0.0.1:3200/postings-search/match/.
3. Paste plain text such as `Senior analyst, 6 years of experience. SQL, Power BI, dbt.` into the box and click `Match`.
4. Read the 10 top postings. Each one shows a score out of 100, the matched skills, the missing skills, a sentence about years and a sentence about the level. The page also prints what it read from your text.

The text stays in the browser. The page sends no request with it, stores nothing in local storage, session storage or cookies, and does not put it in the address (`e2e-static/match.spec.ts` records every request through the whole flow from the search page). It reads pasted text only, up to 20,000 characters, with no file upload.

How it reads and scores (the rules are in `docs/spec.md` and the choices in `docs/adr/0007-resume-matching.md`):

- It looks for the 33 skill words that the generator uses, ignoring case and only as whole words.
- Years are the largest whole number followed by `year` or `years`, and the level is the highest level word found.
- The score is 0.6 for the share of the posting's skills that the resume has, 0.25 for the years fit and 0.15 for the level fit, with 0.5 when a number or a level is missing.

`npm run match-eval` measures how often the posting a resume was built from comes back in the top 1, 5 and 10, counting ties fairly. It makes 500 synthetic resumes with seed 7 from the 2500 demo postings, keeps about three quarters of each posting's skills, adds one to three noise skills, and compares the matcher with two skills-only baselines (the share of the posting's skills that the resume has, and the count of shared skills) and with random order. The hit@k numbers are expected values: postings with equal scores share the places at the cut, so a tie does not depend on the id order. The run below is saved in `docs/eval/match.txt` with its date and command. Nothing reruns it automatically, and `src/lib/match/docs.test.ts` checks that the table is the saved file and that the saved file is what the code prints.

<!-- match-eval:start -->
| method | hit@1 | hit@5 | hit@10 |
| --- | --- | --- | --- |
| matcher | 0.042 | 0.151 | 0.239 |
| share only | 0.019 | 0.081 | 0.144 |
| overlap only | 0.013 | 0.062 | 0.116 |
| random order | 0.000 | 0.002 | 0.004 |
<!-- match-eval:end -->

The matcher is above both skills-only rows at every k, and all three are above random order. The comparison is not fair to the skills-only rows in one way: the synthetic resumes copy the years and the level of the posting they were built from, so those two signals are easy here, and the gain over `share only` comes from them. For 473 of 500 resumes the source posting has the same matcher score as at least one other posting, which is why hit@1 stays low. These rates are from synthetic labels and say nothing about real resumes.

## Benchmark

`npm run bench` loads 100,000 generated records into a throwaway index (`postings-bench`) on the local Elasticsearch, runs 20 fixed queries through the route logic (`handleSearch`) at concurrency 8 with 15 repeats each, with and without the Redis cache, and times a linear scan of the same records in memory. It also compares the hit counts of Elasticsearch and the scan for each of the 20 queries, deletes the index and its cache keys, and prints the report. The run below is saved in `docs/bench/2026-11-24.txt` with its date, command and machine note. The numbers come from one run on one Mac (the machine line is in that file), with Elasticsearch in a container.

<!-- bench:start -->
| mode | requests | p50 ms | p95 ms |
| --- | --- | --- | --- |
| route, no cache | 300 | 14.4 | 33.6 |
| route, no cache, one at a time | 300 | 3.4 | 10.9 |
| route, redis cache hit | 300 | 0.5 | 1.0 |
| scan in memory, one at a time | 300 | 18.8 | 26.2 |
<!-- bench:end -->

In this run the p50 of the scan (18.8 ms, one query at a time) is higher than the p50 of every route row, so the scan is not quicker at this size. The scan is a plain loop over every record, so its work is O(n) in the number of records for every query (see docs/adr/0006-static-demo-and-benchmark.md). Only the 100,000 record size was measured. 20 of 20 queries have the same hit count in both, and the 9 queries without text also have the same first page ids. For the 11 queries with text only the hit count is compared, so this does not show that the order of results matches. Reproduce with these steps:

1. Run `npm run services:up`.
2. Run `BENCH_DIR=<a folder outside the repository, with about 100 MB free> npm run bench`. The script writes the 100,000 generated records there. It uses Redis database 3 (`REDIS_URL` changes it) and deletes only the keys that start with `search:v1:postings-bench:`.

`docs/bench/2026-11-24.txt` is a recorded run. Nothing reruns it automatically, and the CI workflow does not run `npm run bench`. The numbers change a little from run to run. `src/lib/bench/docs.test.ts` checks that every row in the table above is printed in the saved file.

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

`npm run check` runs lint, type check, unit tests with coverage (including the resume matching tests), integration tests (Elasticsearch, Redis and stripe-mock), the Firestore rules tests and the webhook tests, a build with browser tests, a static build with its own browser tests (`npm run e2e:static`), and the dash check. These checks run locally before every push. `npm run bench` is not part of the check. `npm run check` needs a JDK for the emulators. The CI workflow installs JDK 21 (.github/workflows/ci.yml). Run `npm run services:up` and `npm run load-index` first: the integration tests need the services and Docker. The check script sets `ES_URL` and `REDIS_URL` for the integration tests. The check script also sets `STRIPE_MOCK_PORT` (12111 unless it is already set) for the checkout tests. Without `ES_URL` or `STRIPE_MOCK_PORT` the matching integration tests skip with a message, so `npm run test:integration` alone reports them as skipped. The rules tests in `tests/rules` run through `npm run test:rules`, which starts the Auth and Firestore emulators with `firebase emulators:exec` and sets `FIRESTORE_EMULATOR_HOST`. The webhook tests in `tests/rules/webhook.test.ts` run in the same command, because they need the Auth and Firestore emulators too. Run on their own without that variable, they skip with a message. They write to the emulator only and use the project id `demo-postings-search`.

The integration tests (`tests/integration`) create their own indexes (`postings-test`, `postings-test-mixed`, `postings-test-server`, `postings-test-filter`), delete them at the end and use Redis database 1, which they empty. They refuse to run unless `REDIS_URL` ends in `/1`. They do not touch the `postings` index. Coverage thresholds (90 percent) apply to `src/lib` and `src/components`, except the two files that talk to Elasticsearch and Redis (`services.ts` and `load.ts`), which only the integration tests run.

The CI workflow in `.github/workflows/ci.yml` runs the same commands on every pull request, with its own ports set through the variables above.

The browser tests need Chromium from `npx playwright install`. The `e2e` script builds the app first. Before the tests, `e2e/global-setup.ts` runs the load script against `ES_URL` (default `http://127.0.0.1:9200`) into the index `postings-e2e`, so the index holds the 24 fixture postings and the `postings` index is left alone. `npm run e2e` runs inside `firebase emulators:exec` on the `E2E_` ports and builds the app with `NEXT_PUBLIC_USE_EMULATORS` set, so the account tests in `e2e/accounts.spec.ts` have a real Auth and Firestore. The browser tests start their own server on port 3100 (`E2E_PORT` changes it) and use Redis database 2 (the `REDIS_URL` address with the database number set to 2, also when it has none), where they delete only the keys that start with `rate:` and `search:`. The tests run at 1280 and 390 pixels wide, with axe checks on the search page, the empty state, the error state, a posting page, the 404 page, the sign-in page and the Saved page. The dash check (`scripts/check-dashes.mjs`) reads every tracked file and every new file that git does not ignore. It fails on figure dash, en dash, em dash, horizontal bar, two-em and three-em dash, minus sign, zero-width characters (U+200B to U+200D, U+2060, U+FEFF), direction marks and controls (U+200E, U+200F, U+202A to U+202E, U+2066 to U+2069), and any character that becomes one of these after NFKC normalization. It checks file names as well as file contents, and a file that is not valid UTF-8 fails. It does not read package-lock.json, files ending in .png, .ico, .woff, .woff2, .pdf or .svgz, or directories and links to directories, but it still checks their names.

## Alerts plan with stripe-mock

Billing runs against stripe-mock only. No Stripe account, key or CLI is used. stripe-mock returns fixed canned answers and keeps no state, so it never reports a payment. The events that switch alerts on and off are hand-written synthetic files in `data/stripe-events/`, signed with the local test secret `whsec_local`. The billing code has never run against a real Stripe account. See docs/adr/0005-billing.md.

1. Start the services, the emulators and the app as in the accounts steps. The app needs the emulator hosts for the Admin SDK, so start it with `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 NEXT_PUBLIC_USE_EMULATORS=1 npm run dev`. The app refuses to create the Admin SDK client when these hosts are not local or the project id does not start with `demo-`.
2. Sign in as in the accounts steps and click `Alerts` in the bar. The page shows `Free plan`.
3. Click `Upgrade to alerts`. The page goes to the success address and says it is waiting for the confirmation. Checkout alone does not switch alerts on.
4. Find your user id. Run this command and read the `localId` next to your email:

```
curl -s -H 'authorization: Bearer owner' http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-postings-search/accounts:batchGet
```

5. In a second terminal run `npm run send-event -- checkout.session.completed <your user id>`. The page changes to `Alerts plan` and `Alerts are active`. Run `npm run send-event -- customer.subscription.deleted <your user id>` to switch them off, and the first command again to switch them on. Each run stamps the event with the current time. Sending the same event id again prints `duplicate`.

`npm run send-event` posts to `http://127.0.0.1:3000` unless `APP_URL` is set, and refuses any address that is not 127.0.0.1 or localhost (exit code 2). It prints one plain line and exits 1 when `APP_URL` is not an address, when the connection is refused or when there is no answer in 15 seconds. It also exits 1 for an error status and when the app answers `ignored`, which is what `invoice.paid` gets because that event type changes nothing. The line `Ignored: this event type does not change anything` is printed. It exits 0 for `applied`, `duplicate` and `stale`. The answer text is checked in `src/lib/billing/sendcli.test.ts`. Checkout builds its return addresses from `APP_ORIGIN` (default `http://127.0.0.1:3000`, so set it when the app runs on another port) and applies the same rule. The steps that sign in, upgrade, send a signed event and see alerts turn on and off are covered by `e2e/billing.spec.ts`. No test runs the `npm run send-event` script or the `curl` command that looks up the user id. Run them by hand against the emulators with the steps above. The webhook checks (bad signature, old or future signature, big body, replay, out of order events, wrong method) are in `tests/rules/webhook.test.ts`.

## Data

All data is synthetic: the 24 fixture postings are written by hand, and the demo set of 2500 postings is made by the seeded generator. See DATA.md.

## License

All rights reserved. You may view the code and run it to evaluate it. Commercial use needs a paid license from Mehmet Tuzunkan: https://www.linkedin.com/in/mstuzunkan

Outside code contributions are not accepted. Bug reports by issue are fine. Dependencies keep their own licenses, listed in THIRD_PARTY_NOTICES.md.
