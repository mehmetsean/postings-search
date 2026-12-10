# postings-search spec (v0.1)

Status: steps 1 to 7 of 7 are built (scaffold, search API, search page, accounts, billing, static demo and benchmark, resume matching). Everything else below describes planned behavior unless it is written in the present tense.

## Problem

postings-search is one small full-stack job posting search app for learning and portfolio use. It indexes synthetic postings in Elasticsearch, answers filtered and ranked queries through one API route and caches results in Redis. A Next.js search page and posting page use that route, and a signed-in user can save postings and searches and switch on an alerts plan through a checkout against stripe-mock. Check: `npm run check` runs lint, type check, unit tests with coverage, integration tests against Elasticsearch, Redis and stripe-mock, Firestore rules and webhook tests on the emulators, browser tests and a dash check. `npm run bench` runs `scripts/bench.ts`, which prints the latency numbers quoted in the README, and `npm run e2e:static` runs the browser tests of the static demo.

## User and reader

- Reader: an engineer who reads the README, runs the demo and skims the tests.
- User: a person who wants to try search, filters, saved items and alerts on a laptop, with test accounts on a local emulator.
- Not the user: anyone who needs live postings, real payments or a hosted service.

## MVP scope (v0.1)

- Stack: Next.js App Router, TypeScript strict, ESLint, Vitest, fast-check, Playwright with axe, plain CSS design tokens, zod, the official Elasticsearch 8 client and ioredis. See docs/adr/0001-stack.md and docs/adr/0002-search-services.md.
- Prerequisites: Node and Docker (any local engine) are needed. The emulators need JDK 21. The CI workflow puts it on the path and prints `java -version` before the emulators start.
- Data: synthetic postings only. One TypeScript type `Posting` with a zod validator is the only definition of the shape in code. Fields: id, title, company, location, remote policy, seniority, salary min, salary max, currency, skills list, years of experience, posted date, source, url, description. The zod schema mirrors the posting schema of a separate synthetic generator that is not public yet; a test compares keys, enums and nullability to the repo copy at `data/schema/posting.schema.json`. The schema uses snake_case names; the response mapper turns them into camelCase and renames `remote_policy` to `remote`.
- Input formats: the loader reads an Elasticsearch bulk NDJSON file (pairs of an action line and a document line; the app's own index name wins over the one in the action line). The same 24 records are also kept as a JSON file, and a test checks that both files hold the same records. The static demo reads `data/demo/postings.json`, a JSON array of 2500 generated records.
- Search: full text over title, skills and description; filters for remote policy, seniority, location, skills, salary range and posted date; facet counts; highlighted snippets; paging.
- Local services: Elasticsearch, Redis and stripe-mock in docker compose. Firebase Auth and Firestore run in the Emulator Suite with project id `demo-postings-search`. No real Firebase project is used. The app makes no calls to outside services; firebase-tools downloads the emulator file once.
- Accounts: sign in on the emulator, saved postings and saved searches (see the Accounts section and docs/adr/0004-accounts.md). Firestore security rules let only the Admin SDK write the entitlement document, and the billing webhook calls it (see the Billing section). The rules tests use @firebase/rules-unit-testing on the emulator.
- Alerts plan: a checkout flow against stripe-mock (see the Billing section and docs/adr/0005-billing.md). Payloads are hand-written synthetic events in Stripe's event shape, signed with a local test secret. No Stripe CLI and no Stripe account. The webhook verifies the signature and sets the entitlement flag.
- Static demo: a separate static build (`npm run build:static`) that searches the prebuilt JSON file in the browser through `lib/filter`, in a reduced mode with no server, accounts, saved items, alerts or posting pages. It uses the base path `/postings-search`, the path of the GitHub Pages site for this repository (https://mehmetsean.github.io/postings-search/), deployed from main by `.github/workflows/pages.yml`.
- Resume matching (static build only): a pasted text resume is parsed in the browser, and the ten top ranked synthetic postings are shown with the reasons. See the Resume matching section and docs/adr/0007-resume-matching.md.

## Non-goals

- Live fetching or any real posting text.
- Real payments, real email delivery, hosted deployment.
- Crawling, deduplication or LLM extraction (a separate synthetic generator owns data work).
- Multi-tenant features, an admin area, internationalization.
- Any claim about users, production use or scale.

## Options

- Search engine: Elasticsearch is used for the server mode because the project goal includes running it as a service. Postgres full-text is left out, to keep one search service. A browser-only index over the prebuilt file is used for the static mode only, because it has no server boundary to show.
- Cache: with a cache, the app has a second service to run and test; without it the route is simpler. Chosen: cache, with the benchmark printing both cases so the cost is visible.
- Baseline: a linear scan of the records in memory (`lib/filter`) is the reference for hit sets and timing in the benchmark. It is O(n) per query for n records, plus O(m log m) to sort the m matches.

## Architecture

Data flow:

1. The loader (`npm run load-index`) reads the bulk NDJSON file, validates every document with zod, and indexes it into Elasticsearch.
2. A client sends `GET /api/search` with query parameters. The search page does this from the browser.
3. The route counts the request against the rate limit, validates and normalizes the parameters, then builds the Elasticsearch query with one pure function.
4. The route looks up the normalized key in Redis first, and stores the response for 30 seconds on a miss.
5. The route returns JSON. The search page renders results, facets and highlights.

```mermaid
flowchart LR
  F[Bulk NDJSON file] --> L[Loader and validator]
  L --> ES[(Elasticsearch)]
  B[Browser UI] --> A[GET /api/search]
  A --> V[Validate and normalize]
  V --> R[(Redis cache and rate limit)]
  R -->|miss| Q[Query builder]
  Q --> ES
  A --> B
  B --> FA[Firebase emulator: saved items and plan]
  B -->|ID token| C[POST /api/stripe/checkout]
  C --> ST[stripe-mock]
  E[Signed synthetic event] --> W[POST /api/stripe/webhook]
  W -->|Admin SDK, one transaction| FA
```

Module boundaries: `lib/posting` (type and validator), `lib/bulk` (NDJSON loader), `lib/search/params` (parameters), `lib/search/query` (query builder), `lib/search/mapper` and `lib/search/highlight` (response), `lib/search/cachekey`, `lib/search/ratelimit`, `lib/search/handler` (the route logic, with every service passed in), `lib/search/services` (Elasticsearch and Redis clients) and `app/api/search/route.ts` (a thin wrapper). UI: `lib/ui/state` (URL state and salary input), `lib/ui/loader` (request, abort and debounce), `lib/ui/response` (answer shape check and error messages), `lib/ui/format` (display text), `lib/search/byid` (get one posting), `components/` (the search box, filters, results and highlight rendering) and `app/page.tsx` and `app/postings/[id]/page.tsx` (pages). Accounts: `lib/accounts/model` (data model and limits), `lib/accounts/config` (emulator switch), `lib/accounts/messages`, `lib/accounts/entitlement` (the Admin SDK writer), `lib/accounts/firebase` and `lib/accounts/store` (the only files that call the client SDK), `components/AccountProvider` (the only component that uses them) and `components/AccountContext` with the bar, sign-in form, save button, save-search form and saved lists, plus `app/signin/page.tsx` and `app/saved/page.tsx`. Billing: `lib/billing/config` (settings), `lib/billing/webhook` (signature check), `lib/billing/events` (event mapping), `lib/billing/record` (transaction with the event id), `lib/billing/handler` (both routes, with every service passed in), `lib/billing/services` (the only file that creates the Stripe and Admin SDK clients), `lib/billing/client` (the browser call), `lib/billing/samples` (synthetic events and signing), `lib/billing/route` (404 when accounts are off, 405 for other methods), `components/AlertsPanel`, `app/alerts/page.tsx` and `app/api/stripe/checkout|webhook/route.ts` (thin wrappers). Static mode and benchmark: `lib/filter/words` (word splitting), `lib/filter/filter` (`prepare` and `runFilter`: the filter rules of the API, sort, paging and facets in one pass), `lib/filter/highlight` (text segments), `lib/filter/respond` (the answer in the API shape), `lib/filter/static` (a `fetch` replacement that loads the JSON once), `lib/generate/generate` (seeded generator, output formats and argument parsing), `lib/bench/bench` (the 20 queries, percentiles and the request pool), `components/StaticSearch`, `app/page.static.tsx`, `app/layout.static.tsx` and `app/not-found.static.tsx` (the only pages in the static build), and the scripts `scripts/generate.ts`, `scripts/build-static.mjs`, `scripts/serve-static.mjs` and `scripts/bench.ts`.

## API contract: GET /api/search

Parameters are all optional, and repeated keys are not allowed:

| name | type | rule |
| --- | --- | --- |
| q | string | 0 to 200 characters after normalizing, no control characters (see below) |
| remote | string | one of `onsite`, `hybrid`, `remote` |
| seniority | string | one of `intern`, `junior`, `mid`, `senior`, `staff`, `lead` |
| location | string | 1 to 80 characters after normalizing, no control characters (see below) |
| skills | string | comma list, at most 10 items, each 1 to 40 characters, no control characters (see below) |
| salaryMin | integer | 0 to 10000000, USD per year |
| salaryMax | integer | 0 to 10000000, not below salaryMin |
| postedWithin | integer | days, 1 to 365 |
| page | integer | 1 to 100, default 1 |
| pageSize | integer | 1 to 50, default 20 |
| sort | string | `relevance` (default) or `date` (newest first); ties are broken by id ascending |

Filter rules:

- `q` must have every word in the same field (title, skills or description). The query asks for a boost of 3 on the title and 2 on skills; a test checks that title hits rank before a description-only hit. Words are not stemmed: `engineers` does not find `Engineer` (tested).
- `location` needs every word, in any order and any case.
- `skills` needs every listed skill. Skills match whatever the case in the stored posting, because the skills field has a lowercase normalizer.
- The salary filter matches a posting when its range overlaps the requested range, edges included. Only USD postings with both salary fields set can match. Postings in other currencies or with a null salary never match a salary filter. A request with only `salaryMin` keeps postings whose top salary is at least that value. A request with only `salaryMax` keeps postings whose bottom salary is at most that value.
- `postedWithin` keeps postings with a posted date on or after today minus that many days, in UTC. The clock is injected and pinned in tests. The environment variable `SEARCH_NOW` pins it for the browser tests (`e2e/search.spec.ts` checks 12 postings for 30 days and none for 7 days).
- Responses show salary fields as null when the posting has none.

Control characters: `q`, `location` and `skills` reject Unicode category Cc (U+0000 to U+001F and U+007F to U+009F), the direction controls U+202A to U+202E and U+2066 to U+2069, and U+FEFF. No other character is rejected for this rule; the zero-width non-joiner U+200C and joiner U+200D are allowed because real text needs them (tested).

Normalization: defaults filled; `q` and `location` trimmed, runs of whitespace collapsed to one space and lowercased; skills lowercased, deduplicated and sorted. A `q` made only of zero-width characters (U+200B to U+200D, U+2060) after trimming counts as empty (tested). These are the only normalizations. The cache key is `search:v1:<index>:` followed by the normalized parameters, so parameter order and skill order do not matter and two indexes never share an entry.

Limits: `page * pageSize` is at most 1000. The rate limit is 60 requests per 60 seconds per remote address, as a fixed window counted in Redis. The address comes from the socket, set by `server.mjs` in the `x-remote-address` header, overwriting any value the client sent. `server.mjs` also adds a secret header, a new random value made at every start that a preset environment value cannot replace. The route accepts the address only when the secret matches and the value is an IP address; anything else counts as `unknown`, one shared bucket. Without `server.mjs`, or behind a reverse proxy, all callers share one bucket. The rate limit fails open when Redis is down. The route ignores request bodies. Methods other than GET get 405; HEAD and OPTIONS also send `Allow: GET`. The real server test checks POST, DELETE, HEAD and OPTIONS. The cache expires after 30 seconds, and a Redis failure skips the cache.

Response 200:

```json
{
  "total": 0,
  "page": 1,
  "pageSize": 20,
  "tookMs": 0,
  "cached": false,
  "hits": [
    { "id": "", "title": "", "company": "", "location": "", "remote": "remote",
      "seniority": "senior", "salaryMin": 0, "salaryMax": 0, "currency": "USD",
      "skills": [], "postedDate": "",
      "highlights": { "title": [[{ "text": "", "mark": false }]], "description": [] } }
  ],
  "facets": { "remote": [{ "value": "", "count": 0 }], "seniority": [], "skills": [] }
}
```

Facets count the postings that match the query. The filters sit in `post_filter`, and each facet is a filter aggregation that applies every filter except its own: the remote facet ignores `remote`, the seniority facet ignores `seniority`, so the other values stay listed with their counts. The skills facet applies all filters, including `skills`, so with `skills=sql` it lists `sql` with the full result count and counts only the other skills of postings that have `sql` (checked by hand in `src/lib/filter/filter.test.ts`). Integration tests check this with counts derived by hand from the fixture. The skills facet shows the 20 most common skills, lowercase.

Highlights are lists of fragments, and each fragment is a list of segments with a `mark` flag. Elasticsearch gets fixed pre and post tags and escapes the text; the mapper splits on the tags and decodes the escapes, so the UI renders segments as text, never as HTML.

Errors are always `{ "error": { "code": "", "message": "", "field": "" } }`:

- 400 `invalid_param` for: unknown key, wrong type, out of range, repeated key, salaryMax below salaryMin, page times pageSize above 1000. `field` names the parameter.
- 429 `rate_limited`, with a `Retry-After` header in seconds.
- 503 `search_unavailable` when Elasticsearch cannot be reached, or when its answer has `timed_out` true or a failed shard. Such a partial answer is never cached. A Redis failure skips the cache and answers.
- 500 `internal` for anything else, with no stack trace in the body. A missing index is one case: run `npm run load-index` first.

## Search page

Design choices are in docs/adr/0003-search-ui.md. Each line names the test that checks it.

- The address bar holds the whole search: `q`, `remote`, `seniority`, `skills`, `salaryMin`, `salaryMax`, `postedWithin`, `sort` and `page`, with the same names and rules as the API. Values the API would reject are dropped when the page reads the URL. `q` is lowercased before it is cut at 200 characters, in the same order as the API parser. `src/lib/ui/state.test.ts` has property tests, with any text up to 250 characters of full Unicode, that the API accepts every query the page builds and keeps its `q` unchanged, plus a case with `İ` repeated 150 times. `e2e/search.spec.ts` checks reload, the back button and an invalid URL.
- Typing waits 250 ms after the last key, then replaces the URL, which starts one request. Enter searches at once. Escape clears the box and the search, and adds no history entry when the search is already empty. A chip, sort or salary change within the delay keeps the typed text, and a navigation (the back button) drops a waiting search. `src/components/SearchApp.test.tsx` checks the timing with a fake clock and each of these cases (chip, sort and salary separately), and `e2e/keyboard.spec.ts` and `e2e/search.spec.ts` check Enter and Escape in a browser.
- A newer request aborts the older one, and an answer from an older request is dropped even if its fetch ignores the abort. `src/lib/ui/loader.test.ts` and `src/components/SearchApp.test.tsx` check it, and `e2e/search.spec.ts` delays the older answer in a browser.
- Changing a filter, the sort or the query sets the page back to 1. Chips come from the facet counts of the answer, and a user can pick another remote or seniority value after the first (`e2e/search.spec.ts`). A filter that is set stays visible with count 0 when the facets do not list it, and after a failed search the chips keep the values of the last good answer but show no counts until a search works again (`src/components/SearchApp.test.tsx`, `src/components/Filters.test.tsx`). Previous, Next and the page 1 link move focus to the result status line (`src/components/SearchApp.test.tsx`, `e2e/search.spec.ts`). A page past the last page shows "Page N is past the last page" with a link to page 1 (`src/components/SearchApp.test.tsx`, `e2e/search.spec.ts`). The salary range is a small form with two whole numbers in USD.
- Paging stops at the API limit: the page count is the number of results capped at 1000, divided by the page size of 10, so at most 100 pages, and Next is not offered on the last one. When there are more than 1000 results the status line reads "Showing the first 1000 of N postings, page P of 100" (`src/lib/ui/state.test.ts`, `src/components/SearchApp.test.tsx`, `e2e/search.spec.ts` for the server mode and `e2e-static/static.spec.ts` for the static mode).
- Each result shows title, company, location, remote policy, seniority, salary or "Salary not listed", skills, posted date and highlight text. Marked pieces are `mark` elements made from text, with no HTML string (`src/components/Highlighted.test.tsx`).
- The posting page `/postings/<id>` is rendered on the server from Elasticsearch by id. An id that does not match the posting id pattern or is not in the index gives a 404 page titled "Posting not found". Any other unknown path gives a 404 page titled "Page not found" (`e2e/posting.spec.ts`). A missing index or any other Elasticsearch error shows the error page, not the 404 page (`src/lib/search/byid.test.ts`, `tests/integration/byid.test.ts`). The back link rebuilds the search from the `from` value through the same URL reader, so only known values come back. `tests/integration/byid.test.ts` and `e2e/posting.spec.ts` check it.
- States: loading shows the text "Loading results" and sets `aria-busy`. Empty shows "No postings match" and a Clear filters button. Status 429 shows "Too many searches, wait a moment", 503 shows "Search is unavailable", anything else shows "Something went wrong with the search", each with a Try again button (`src/components/SearchApp.test.tsx`, `e2e/search.spec.ts`). A request with no answer after 10 seconds is aborted and shows the last of these messages (`src/lib/ui/loader.test.ts` and `src/components/SearchApp.test.tsx` with a fake clock).
- Keyboard and screen readers: a skip link comes first, every control can be reached with Tab, the focus ring is 3 pixels wide from the design tokens, results are a list of links, and the status line is a live region that says the result count. `e2e/keyboard.spec.ts` walks every control with Tab at 1280 and 390 pixels and checks the ring width on each.
- Phone layout at 390 pixels: the filters sit behind a Filters button (`aria-expanded`), and the page has no horizontal scroll, also with the filters open and a 40 character skill chip, a 200 character query, the error state, a posting page and the 404 page. axe finds no violations on the search page, the empty state, the error state, a posting page and the 404 page at 1280 and 390 pixels. `e2e/search.spec.ts` checks the Filters button and each of these overflow cases, and `e2e/axe.spec.ts` the axe results.

## Accounts

Design choices are in docs/adr/0004-accounts.md. Each line names the test that checks it.

- The account features exist only when `NEXT_PUBLIC_USE_EMULATORS` is set when the app is built with `next build` (`npm run build`), because the pages are prerendered and Next.js writes the value into the browser code at build time, so `next start` (`npm start`) uses the value from the build and ignores the variable at start. Only `npm run dev` reads it when it starts. Without it there is no account bar, no Save button and no save-search form, `/signin` and `/saved` give the 404 page, and search works as before (`src/components/AccountBar.test.tsx`, `src/components/SaveButton.test.tsx`, `src/components/SearchApp.test.tsx`, `src/lib/accounts/config.test.ts`).
- Sign in: `/signin` has email and password with Sign in and Create account, and a Continue as guest button (anonymous sign-in). Wrong password, an email that is already used and a weak password show a plain message (`src/components/SignInForm.test.tsx`, `src/lib/accounts/messages.test.ts`, `e2e/accounts.spec.ts`). A bar above the page shows "Signed in as" with the email and a Sign out button, and a Saved link (`e2e/accounts.spec.ts`).
- Saved postings: a Save button on each result and on the posting page, named with the posting title. The button reads "Remove from saved" for a saved posting. The Saved page lists them as links to the posting page, with a Remove button. They are still there after a reload (`src/components/SaveButton.test.tsx`, `e2e/accounts.spec.ts`).
- Saved searches: "Save this search" stores a name and the current address bar query. The query goes through the search page URL reader, so unknown and invalid values are dropped, and the page number is reset to 1. The Saved page lists them as links that reopen the search. A user can keep 20 saved searches, and the 21st shows "You can save 20 searches. Remove one first." (`src/lib/accounts/model.test.ts`, `src/components/SaveSearch.test.tsx`, `e2e/accounts.spec.ts`).
- Account calls (sign in, sign out, save, remove) that get no answer after 10 seconds end with a message: "No answer from the service, try again" for sign in and sign out, and a text that says the change may have been made for a save or remove (`src/lib/accounts/timeout.test.ts`, `src/lib/accounts/messages.test.ts`, `src/components/AccountProvider.test.tsx`). With no answer from the sign-in service after 10 seconds, or no snapshot of the saved items, the pages show a problem instead of loading forever (`src/components/AccountProvider.test.tsx`, `src/components/SavedLists.test.tsx`). Sign out is disabled while it waits and shows a failure (`src/components/AccountBar.test.tsx`). The sign-in message clears when the email or password is edited, and a second submit while one waits is ignored (`src/components/SignInForm.test.tsx`). Signing out as a guest loses that guest's saved items. Names and texts that look empty or hold control characters are refused (`src/lib/accounts/model.test.ts`). A failed load of the saved items shows "Could not load your saved items" and keeps the items already shown (`src/components/SavedLists.test.tsx`). The Save button is disabled while it waits for an answer (`src/components/SaveButton.test.tsx`).
- Sign out removes the Saved link and the saved items from the page, and `/saved` then asks to sign in (`e2e/accounts.spec.ts`). Another user does not see the saved items (`e2e/accounts.spec.ts`, `tests/rules/rules.test.ts`).
- Rules: the owner can read, create, update and delete the items above. Another user and a signed-out visitor cannot. Documents with an extra key, a missing key, a wrong type, empty or too long text, a posting id that differs from the document id or a time chosen by the client are denied. Text that is blank or holds control characters is denied. Saved search ids other than `s1` to `s20` are denied, a saved search cannot be updated, a 21st search is denied after 20 are filled, and every other path is denied (`tests/rules/rules.test.ts`).
- Entitlement: `users/{uid}/entitlements/alerts` can be read by its owner and written only by the Admin SDK. A client create, update and delete fail, also for the owner (`tests/rules/rules.test.ts`). `setAlertsEntitlement` is the writer, and it rejects a uid that could change the path (`src/lib/accounts/entitlement.test.ts`). `src/lib/accounts/entitlement.test.ts` lists the source files that name the flag: the data model, the writer, the store, the provider and the billing code.
- Accessibility: axe finds no violations on the sign-in page and the Saved page (with items and with 60 character values and a long email) at 1280 and 390 pixels, neither page has horizontal scroll at 390 pixels, and every control on both pages can be reached with Tab and shows the 3 pixel focus ring (`e2e/accounts.spec.ts`).

## Billing

Design choices are in docs/adr/0005-billing.md. Each line names the test that checks it. The page exists only when accounts are on, like `/saved`.

- The alerts page `/alerts` shows "Free plan" or "Alerts plan" and whether alerts are active. It reads `users/{uid}/entitlements/alerts` live, so it changes when the webhook writes. An "Upgrade to alerts" button shows only while alerts are off. A signed-out visitor is asked to sign in, and without accounts the page gives the 404 page (`src/app/alerts/page.test.tsx`, `src/components/AlertsPanel.test.tsx`, `src/components/AccountProvider.test.tsx`, `src/lib/accounts/store.test.ts`, `e2e/billing.spec.ts`).
- The Upgrade button sends the Firebase ID token to `POST /api/stripe/checkout`. The route checks the token, makes a subscription mode Checkout Session in stripe-mock for that user and answers with the local path `/alerts?checkout=success&session=<id>`. A missing or rejected token gets 401, and a failed or slow session gets 502. The success and cancel addresses use the configured `APP_ORIGIN` (default `http://127.0.0.1:3000`, which must be `http://127.0.0.1` or `http://localhost` with a port), never the Host header of the request. The button is disabled while it waits, and the page shows an error after 20 seconds without an answer (`src/lib/billing/handler.test.ts`, `src/lib/billing/config.test.ts`, `src/lib/billing/client.test.ts`, `src/components/AlertsPanel.test.tsx`, `tests/integration/checkout.test.ts` against the real stripe-mock, `e2e/billing.spec.ts`). The server answers within 15 seconds: the token check gets 10 seconds and the session 5 more (`stripeWaitMs` in `src/lib/billing/config.ts`, used both as the Stripe client timeout and as the cap in `handleCheckout`). That is inside the 20 seconds the page waits. `src/lib/billing/handler.test.ts` checks it with a fake clock, a token check that takes 9.999 seconds and a session that never answers: there is no answer at 14.998 seconds and a 502 at 15 seconds.
- The page accepts only an answer path of the form `/alerts?checkout=success&session=cs_...` (`src/lib/billing/client.test.ts`, with a property test over arbitrary text).
- The success address does not switch alerts on. The page then says "Checkout finished. Waiting for the confirmation", and after 10 seconds without one it shows "Still no confirmation. Reload the page in a moment." The cancel address shows "Checkout was cancelled. No payment was made." (`src/components/AlertsPanel.test.tsx` with a fake clock, `e2e/billing.spec.ts`).
- The webhook `POST /api/stripe/webhook` verifies the `Stripe-Signature` header over the raw body with the local secret. The age of a signature is the current time, rounded down to whole seconds, minus the stamp. A missing header, a wrong secret, a changed body, a header with more than one `t` entry or a `t` value that is not 1 to 15 digits (leading zeros are allowed), or an age above 300 or below minus 300 gets 400 with the body `{"error":"bad_signature"}` and writes nothing. In clock time this accepts a stamp up to 300.999 seconds old and up to 300 seconds ahead, and rejects 301 seconds old and 300.001 seconds ahead. The reason is written to the server log, without the body, and not sent to the caller. The check for a stamp ahead of the clock is the app's own (`webhook.ts`) (`src/lib/billing/webhook.test.ts`, which also computes one header by hand, `src/lib/billing/handler.test.ts`, `tests/rules/webhook.test.ts`, which also sends a stamp 301 seconds ahead).
- The body is read as a stream. A body over 65536 bytes gets 413 as soon as the bytes read pass the limit or the Content-Length header says so, and the rest is not read. A Content-Length that is not 1 to 15 digits gets 400, and a body of exactly 65536 bytes is read. Reading the body has a 10 second limit (`bodyWaitMs` in `src/lib/billing/webhook.ts`): a stream that sends nothing and never ends gets 408 with `{"error":"too_slow"}` at 10 seconds and is cancelled, and a stream that fails gets 400 with `{"error":"bad_body"}`. With the 10 second limit on the database write, the webhook answers within 20 seconds (`src/lib/billing/handler.test.ts` with a stream that counts its pulls, and with a fake clock: a body that ends at 9.998 seconds is applied, and with a write that never answers the 500 comes at 19.998 seconds; `tests/rules/webhook.test.ts`).
- A signed `checkout.session.completed` in subscription mode with a paid status and a user id of the form `[A-Za-z0-9]{1,128}` sets the flag on. A signed `customer.subscription.deleted` with such a user id in its metadata sets it off. Live mode events, other event types (`invoice.paid` is one) and unsafe user ids get 200 and write nothing. A signed body that is not an event gets 400. `mapEvent` never throws for any JSON value (`src/lib/billing/events.test.ts` with property tests, `tests/rules/webhook.test.ts`).
- Order: the same transaction keeps the newest `created` time applied for each user in `billingState/{uid}`. An event with an older `created` time answers `stale`, records its event id and leaves the flag alone, so a late `checkout.session.completed` after a newer `customer.subscription.deleted` does not switch alerts back on. An equal time is applied in arrival order (`src/lib/billing/record.test.ts`, `tests/rules/webhook.test.ts`).
- Replay: the event id is stored as `billingEvents/{eventId}` in the same transaction as the flag. A second delivery of the same id answers `duplicate` and changes nothing, also when the flag was changed in between, and two parallel deliveries give one `applied` and one `duplicate` (`src/lib/billing/record.test.ts`, `tests/rules/webhook.test.ts`).
- Clients cannot read or write `billingEvents` or `billingState`, also not the user named in an event. `firestore.rules` has an explicit match with `allow read, write: if false` for each (`tests/rules/rules.test.ts`).
- Both routes answer 404 for every method when accounts are off, like `/alerts` (`src/lib/billing/route.test.ts`).
- Both routes answer 405 with `Allow: POST` for GET, HEAD, OPTIONS, PUT, PATCH and DELETE (`tests/rules/webhook.test.ts`).
- The Admin SDK is used only when the emulator hosts are local and the project id starts with `demo-`. The Stripe key and webhook secret must start with `sk_test_local` and `whsec_local`, and the stripe-mock port must be a port number (`src/lib/billing/guard.test.ts`, `src/lib/billing/config.test.ts`).
- Sample events: `npm run send-event -- <type> <uid> [event id]` signs one file from `data/stripe-events/` and posts it to a running app on a local address. The event gets the current time as its `created` time, so a later send is never stale against an earlier one, and on, off and on again works for one user (`src/lib/billing/samples.test.ts`, `tests/rules/webhook.test.ts`). The file loader, the user id and event id replacement, the signing and the post are checked in `src/lib/billing/samples.test.ts`, and `e2e/billing.spec.ts` uses the same helper to turn alerts on, off and on again in a browser. The steps that sign in, upgrade, send a signed event and see alerts turn on and off are covered by `e2e/billing.spec.ts`. No test runs the `npm run send-event` script or the `curl` command that looks up the user id. Run them by hand against the emulators with the README steps.
- Accessibility: axe finds no violations on `/alerts` with a free plan, while waiting for the confirmation, with alerts active and in the cancel state, at 1280 and 390 pixels. The page has no horizontal scroll in the free, active and error states, and every control can be reached with Tab and shows the 3 pixel focus ring (`e2e/billing.spec.ts`).

## Test plan

Built (steps 1 to 7):

- unit tests for the posting validator, the fixture and NDJSON loaders, the parameter parser, the query builder, the highlight splitter, the response mapper, the cache key, the rate limit window boundary with a fake clock and the route handler with fake services.
- Property tests with fast-check cover the loader (random input loads or gives a clean error), the parameter parser (never throws, returns an object or a field error), the cache key (parameter order and skill order do not matter) and the query builder (only allowed clauses).
- Integration tests (`npm run test:integration`) run against real Elasticsearch and Redis in Docker, with every count derived by hand from the fixture: q, each filter, salary edges, null and non-USD salaries, a mixed-case skill found by the lowercase value, a script tag in a description returned as text, facet counts, paging with no gaps or repeats, a cache hit on a repeat, the 61st request limited (also through the real server with spoofed headers), Redis down failing open and adding under 200 ms per request after the first, and Elasticsearch down giving 503.
- They skip with a message when `ES_URL` is not set; `npm run check` sets it.
- Step 3 adds unit tests for the URL state, the loader with abort and debounce, the answer parser and the display text, component tests (Vitest with jsdom) for every page state, a get by id integration test, and Playwright tests against the real server at 1280 and 390 pixels: results as you type with counts derived by hand from the fixture, chips, paging, opening a posting and coming back, the empty state, error states by intercepting `/api/search`, keyboard-only use and axe.
- Step 4 adds unit tests for the account data model (with a property test on the query limit), the emulator switch, the error messages and the entitlement writer, component tests for the account bar, sign-in form, save button, save-search form and saved lists, Firestore rules tests on the emulator (`npm run test:rules`, which starts the emulators itself and skips with a message when `FIRESTORE_EMULATOR_HOST` is not set) and Playwright tests for sign up, sign in, saving, reopening and sign out, run against the Auth and Firestore emulators on their own ports.
- Step 5 adds unit tests for the event mapping (with a property test that it never throws), the signature check, the transaction with the event id, both route handlers with fake services, the settings, the local-only guard, the sample events and the browser call, component and provider tests for the alerts page, integration tests of checkout against the real stripe-mock (`npm run test:integration` with `STRIPE_MOCK_PORT`, set by `npm run check`), webhook tests on the Auth and Firestore emulators through the route module (`npm run test:rules`, in `tests/rules/webhook.test.ts`), and Playwright tests that sign in, open the alerts page, upgrade, send the signed event and see alerts turn on and off.
- `src/lib/billing/services.ts` is left out of the coverage count, because it only creates the Stripe and Admin SDK clients.
- `tests/integration/checkout.test.ts` runs its Stripe client against stripe-mock, `tests/rules/webhook.test.ts` runs its Admin SDK client through the routes, and `e2e/billing.spec.ts` runs its token check.
- Step 6 adds unit tests for the word splitter, the filter rules (`src/lib/filter/filter.test.ts`, with counts derived by hand from the 24 fixture postings: each filter, the salary edges, null and non-USD salaries, the injected clock, sort, paging and the three facet rules), the highlight segments, the answer shape and the in-browser fetch (loaded once, 400 for a bad parameter, 503 and a retry, an aborted request), the generator (the same seed gives the same records, every record passes the validator, bad arguments give named errors, the output formats read back), the percentile, request pool and the 20 queries, the static server paths, and the README table against the saved bench file (`src/lib/bench/docs.test.ts`, which also checks the screenshot sizes and that the repository holds no other image).
- Property tests with fast-check (`src/lib/filter/properties.test.ts`) check, on 400 generated postings, that the total equals the count of an independent predicate, that paging gives every hit once, that date sort keeps its order, that an added filter never adds hits and that each facet ignores its own filter.
- The static filter integration test (`tests/integration/filter.test.ts`, which skips when `ES_URL` is not set) loads the fixture and 300 generated postings into a separate index and compares random filter-only queries with Elasticsearch for the total, the ids in order and the facets (60 runs, with salary values on multiples of 1000 so edges are hit), compares hit sets for eleven text queries, and compares the word splitter with `_analyze` for eight strings.
- Browser tests of the static build (`e2e-static/static.spec.ts`, `npm run e2e:static`) run at 1280 and 390 pixels and are listed in the README.
- The bench script is run by hand, and its pure parts are tested.
- Three smaller checks cover the carried fixes: a too large webhook body whose cancel never finishes still answers 413 at once (`src/lib/billing/handler.test.ts`), and the text and exit codes of `npm run send-event` (`src/lib/billing/sendcli.test.ts`).
- Step 7 adds unit and property tests for the resume parser and the scorer (`src/lib/match/resume.test.ts`, `src/lib/match/score.test.ts`), tests for the labeled resume maker and the hit counts (`src/lib/match/eval.test.ts`), a test that checks every README number against the saved run and that the saved run is what the code prints (`src/lib/match/docs.test.ts`), component tests for the page (`src/components/MatchPage.test.tsx`), and browser tests of the static build (`e2e-static/match.spec.ts`).
- Property-based: the validator rejects every record with one field removed or replaced by a boolean (`src/lib/posting.test.ts`).

Planned:

- The loader is planned to be run once against the real generator export when it exists. It has been run on 5000 generated records (`src/lib/generate/generate.test.ts`, which writes the file to a temporary folder) and on 100,000 in the benchmark.

## Resume matching

Each line names the test that checks it.

- The page `/match/` of the static build takes pasted plain text only, with no file upload (`e2e-static/match.spec.ts`).
- The text is limited to 20,000 characters. 20,000 is accepted and 20,001 gives the message `The resume text is too long: 20,000 characters at most, and this one has 20,001.` (`src/lib/match/resume.test.ts`, `src/components/MatchPage.test.tsx`, `e2e-static/match.spec.ts`).
- Skills come from the skill words of the generator (33 words, `skillVocabulary`). A skill matches ignoring case, only as a whole word, and a space inside a skill matches any white space, so `power bi` matches across a line break and `sql` does not match inside `postgresql`. Names with symbols such as `c++` and `node.js` work with the same pattern builder (`src/lib/match/resume.test.ts`).
- A hyphen or a joined form is not matched: `power-bi` and `powerbi` give nothing. A hyphen ends a word, so `T-SQL` matches `sql` (`src/lib/match/resume.test.ts`).
- Years are the largest whole number directly followed by year, years, yr or yrs. A fraction is dropped (`3.9 years` gives 3), a number above 40 is ignored, a range gives its last number (`5-7 years` gives 7), a spelled out number gives nothing (`five years`), and the largest of all mentions counts, so `10 years ago` can be read as 10, and `25 years old` reads as 25 (`src/lib/match/resume.test.ts`).
- The level is the highest of intern, junior, mid, senior, staff and lead found as a whole word, with `mid-level`, `mid level` and `midlevel` for mid. The words lead and staff count as levels even when they are a verb or a noun (`I lead a team`, `managed staff`), and the highest word wins, so `junior analyst, lead generation` reads as lead (`src/lib/match/resume.test.ts`).
- The score is 0.6 times the skill share, plus 0.25 times the years fit, plus 0.15 times the level fit. It is from 0 to 1, it reaches both ends, and adding a skill to the resume never lowers it (`src/lib/match/score.test.ts`, with property tests).
- The skill share is the matched skills divided by the posting's skills. The years fit is 1 when the resume has at least the asked years and otherwise falls in a straight line to 0. The level fit falls by one fifth for each step between levels. A missing number or level on either side gives 0.5 (`src/lib/match/score.test.ts`, with values worked out by hand).
- The ranking sorts by score, high first, then by posting id. Postings that share no skill with the resume are left out, and ten are shown. The order does not depend on the order of the input. An empty list of postings gives no matches, and so does a posting with no skills (`src/lib/match/score.test.ts`).
- Each result shows the score out of 100, the matched skills, the missing skills, a sentence about years and a sentence about the level, all as text (`src/components/MatchPage.test.tsx`, `e2e-static/match.spec.ts`).
- The page shows what it read from the text (skills, years, level), an empty state when no known skill is found, and an error with a new try when the postings file cannot be loaded (`src/components/MatchPage.test.tsx`, `e2e-static/match.spec.ts`).
- The text stays in the browser: no request carries it, nothing is written to local storage, session storage or cookies, and the address does not change, through the whole flow from the search page (`e2e-static/match.spec.ts`).
- The page has no axe violations, no horizontal scroll at 390 pixels with an unbroken text of 5000 characters, a 3 pixel focus ring on every control, and works with the keyboard alone (`e2e-static/match.spec.ts`).
- The hit rate is measured by `npm run match-eval` on 500 synthetic resumes made from the 2500 demo postings with seed 7. It prints the expected hit at 1, 5 and 10 for the matcher, for `share only` (the same skill share with no years or level), for `overlap only` (the count of shared skills) and for random order. Postings with equal scores share the places at the cut, so the id order does not decide a hit, and the report says for how many resumes the source posting is tied. The synthetic resumes copy the years and level of their posting, so those two signals are easy in this measurement. One run is saved in `docs/eval/match.txt` with its date and command, and a rerun overwrites it. The README quotes it (`src/lib/match/docs.test.ts`, `src/lib/match/eval.test.ts` for a hand-built tie).
- The same seed gives the same resumes, every resume keeps at least one skill of its posting, and noise and dropped skills both occur (`src/lib/match/eval.test.ts`).

## Benchmark

`scripts/generate.ts` makes 100,000 synthetic records from a seed. `npm run bench` (`scripts/bench.ts`) writes them to the folder named by `BENCH_DIR`, outside the repository, loads them into the index `postings-bench` on the local Elasticsearch, runs a fixed set of 20 queries (`src/lib/bench/bench.ts`) at concurrency 8 with 15 repeats each through `handleSearch`, and prints p50 and p95 latency with the Redis cache off and on, and one query at a time without the cache. It times the same 20 queries on a linear scan of the same records in memory with the same filters and no Elasticsearch, and prints whether the hit counts of Elasticsearch and the scan agree on each query, and whether the first page ids agree for the queries without text. It deletes the index and its cache keys at the end. The dev index keeps the 24 fixture postings and is not touched. One run is saved in `docs/bench/2026-11-24.txt` with the date, the command and a machine line (chip, cores, memory and system version, no serial number). The README quotes only rows of that file, says they come from one Mac, and says what the scan row shows. In that run the scan has a higher p50 than the route row with no cache, one at a time. The two concurrency 8 rows depend on machine load and are not compared with the scan. Counts agree on 20 of 20 queries. For queries with text, the order of results is not compared. The numbers describe one run with one index size.

## Demo

The static mode is a separate build (`STATIC_DEMO=1`, run by `npm run build:static`) that reuses the search page components and `lib/filter`, and searches `data/demo/postings.json` (2500 synthetic postings) in the browser with no server. The page says it is a reduced mode with synthetic data and no accounts, saved items or alerts. Highlights are rendered as text segments. The clock for posted within is the newest posted date in the file. Two PNG screenshots, taken with Playwright, are in `docs/screenshots/`. The static build also has the `/match/` page, linked from the search page. Design choices are in docs/adr/0006-static-demo-and-benchmark.md and docs/adr/0007-resume-matching.md.

## Limits

- Synthetic data only: ranking quality on real postings is not measured.
- Relevance is Elasticsearch text scoring with field boosts, plus filters. No learning to rank is planned.
- Accounts exist only on the local emulators. Passwords and saved items are lost when the emulators stop. Saved postings have no count cap, because rules cannot check the index, which is a blocker before any real project (docs/adr/0004-accounts.md); saved searches are limited to 20 by their ids.
- Alerts cover checkout and the entitlement flag only. No alert is sent and no alert email is planned.
- stripe-mock returns fixed canned objects, keeps no state and does not send webhooks. The events are hand-written synthetic files, signed locally, and can differ from real ones. The billing code has never run against a real Stripe account.
- Order is kept by the `created` time of each event per user, which has whole seconds only, so two events in the same second are applied in arrival order. Subscription states other than deleted, and refunds, are not handled. `billingEvents` and `billingState` documents are never deleted.
- The webhook gives the database write 10 seconds. After that it answers 500, but the write can still finish later. A sender that retries the same event then gets `duplicate` with the flag already set, so nothing is lost or applied twice, but the sender never sees `applied` for that event (`src/lib/billing/handler.test.ts`).
- Resume matching is keyword matching on 33 skill words, and its hit rate is measured on synthetic resumes built from the postings, so the rate says nothing about real resumes. It is not a hiring decision tool. The page exists in the static build only.
- Skill words used as plain words count as skills (`lean`, `reporting`, `ci` in prose). Synonyms, hyphenated and joined forms and skills outside the 33 words are not found. The words lead and staff can be read as a level when they are not. The years rule can read a number that is not a career length.
- Latency numbers describe one run on one Mac with one index size.
- The static mode ranks with a weighted word count, so the order of text results can differ from the server. Its word splitter is a regular expression that was compared with Elasticsearch on eight sample strings only.

## Build plan (v0.1)

Steps 1 to 7 are built. Steps 1 to 3 form a walking skeleton that runs end to end. Every step is planned to update the README status line. The README says which checks run locally.

1. Scaffold (built): Next.js, TypeScript strict, lint, Vitest, Playwright, design tokens, docker compose for Elasticsearch and Redis, the posting type with validator and a JSON fixture, CI workflow.
2. Search API route (built): index mapping (a lowercase normalizer on the skills keyword field), loader, query with filters, facets, highlighting and paging, validation, Redis cache, rate limit, integration tests in Docker.
3. Search UI (built): results as you type, filter chips, posting page, loading, empty and error states, keyboard use, phone layout, axe checks.
4. Accounts (built): Firebase emulator, sign in, saved postings and saved searches, rules tests.
5. Billing (built): alerts page, Stripe Checkout through stripe-mock, signed webhook sets the entitlement, event id idempotency.
6. Static demo mode (built): pure filter, seeded generator, static build and browser tests, benchmark with a saved run, screenshots, README.
7. Resume matching (built): parsed in the browser, ranked matches with reasons, a measured hit rate on labeled synthetic resumes, the page in the static build.

## License

All rights reserved. You may view the code and run it to evaluate it. Commercial use needs a paid license from Mehmet Tuzunkan: https://www.linkedin.com/in/mstuzunkan

Outside code contributions are not accepted. Bug reports by issue are fine. Dependencies keep their own licenses, listed in THIRD_PARTY_NOTICES.md.

## Liability

Learning and portfolio software, provided as is. It is not a hiring, legal or employment advice tool, and it makes no guarantee about the accuracy of any ranking or match. All postings in the demo are synthetic.
