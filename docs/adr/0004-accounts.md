# ADR 0004: Accounts

## Problem

A signed-in user needs to keep saved postings and saved searches between visits. Some data, the alerts entitlement, must not be writable by the user it belongs to. All of this has to run on a laptop with no real Google project and no outside calls.

## Constraints

- Only the Firebase Emulator Suite runs, with the demo project id `demo-postings-search`. The Firebase documentation describes `demo-` project ids for emulator use (https://firebase.google.com/docs/emulator-suite/connect_and_prototype). No real project, no sign-up, no login.
- The search keeps working when accounts are not set up: with `NEXT_PUBLIC_USE_EMULATORS` unset the account bar, Save buttons and the Saved page are hidden (`src/components/AccountBar.test.tsx`, `src/components/SaveButton.test.tsx`, `src/components/SearchApp.test.tsx`), and `/signin` and `/saved` give the 404 page.
- Every write shape is checked in the security rules, not only in the browser code (`tests/rules/rules.test.ts`).
- Every wait on the emulators ends: an account call with no answer after 10 seconds shows a message (`src/lib/accounts/timeout.test.ts`).
- Emulator ports come from environment variables, so the local check and CI can run side by side (`scripts/emulator-config.test.mjs`).
- Only test users made up for the tests: email addresses end in `example.test` (see DATA.md).

## Options

Auth and storage:

- The Firebase Emulator Suite, with the client SDK in the browser and the Admin SDK on the server. Chosen. The same rules file is the one the tests load.
- Own auth in this repo: not chosen, it would add password storage, sessions and reset flows to this repo.
- NextAuth with a database: not chosen, it would add a user database next to Elasticsearch and Redis.

Where the entitlement lives:

- A field on a user document: a user who can edit their own document could edit the field, unless the rules also guard single fields.
- Its own document, `users/{uid}/entitlements/alerts`, with no client write rule at all. Chosen. The rules say `allow write: if false` for it, and only the owner can read it. `tests/rules/rules.test.ts` checks that a client create, update and delete are denied even for the owner, that listing the collection is denied, and that a write through the Admin SDK works.

Limit on saved items:

- A counter document updated in the same write: a rule would have to read and check it, and the client would have to update two documents in one batch.
- Fixed slot ids for saved searches, `s1` to `s20`. Chosen. The rules accept only those ids, so at most 20 saved searches exist per user, and the client picks the slot inside a transaction that reads the 20 slots, so two saves from two tabs never share a slot and a retry of a search that is already saved adds no copy, because a search with the same name and query is merged into its existing slot (`src/lib/accounts/store.test.ts`). The rules allow a create and no update of a saved search, so a slot is never overwritten. `tests/rules/rules.test.ts` fills 20 slots and rejects a 21st.
- Saved postings have no count cap. The document id is the posting id, so each posting is saved once, but rules cannot look into the search index to check that the id exists, so a user can write any number of made-up ids that match the posting id pattern. This is a blocker before any real project: a cap needs a counter document or a server-side write path, and neither is built.

## Choice

Data model, in `src/lib/accounts/model.ts` (types, limits, paths) and `firestore.rules`:

| Path | Keys | Who writes |
| --- | --- | --- |
| `users/{uid}/savedPostings/{postingId}` | `postingId` (equals the document id), `title` (up to 200, not blank), `company` (up to 120, not blank), `savedAt` (server time) | the owner |
| `users/{uid}/savedSearches/{s1 to s20}` | `name` (up to 60, not blank), `query` (0 to 8000), `savedAt` (server time) | the owner |
| `users/{uid}/entitlements/alerts` | `active`, `updatedAt` (shape is set by `setAlertsEntitlement`) | the Admin SDK only; the owner can read it |

- The rules allow exactly these keys (`hasOnly` and `hasAll`), check each type and size, and require `savedAt` to equal the request time, so a client cannot choose it. Text must hold a character that is not white space or one of the hidden characters named in `src/lib/posting.ts`, and no control characters (Cc), in the rules and in `src/lib/accounts/model.ts`. The rules list the same blank characters as `isBlank`: ASCII white space, the Unicode spaces (U+00A0, U+1680, U+2000 to U+200A, U+202F, U+205F, U+3000), the line and paragraph separators (U+2028, U+2029) and the hidden characters. `tests/rules/rules.test.ts` takes every character below U+10000 that `isBlank` treats as blank and checks that the rules refuse it. Saved postings are also checked against the posting id pattern and the text rules when they are read, and saved search names against the text rules (`src/lib/accounts/model.test.ts`). Any other path is denied, also for the owner. Another user and a signed-out visitor can read and write nothing.
- The 8000 character limit on `query` covers the longest address the search page can build. `src/lib/accounts/model.test.ts` has a property test and a worst-case test for it.
- A saved search stores `canonicalQuery`: the same URL reader as the search page, with the page set to 1. A stored query is cleaned again when it is read, so a document written by hand cannot add parameters to the link on the Saved page.
- `AccountProvider` is the only component that talks to Firebase. `src/lib/accounts/firebase.ts` is the only file that is left out of the coverage count, because it only creates the SDK objects and connects them to the emulator ports. `AccountProvider.test.tsx` and `store.test.ts` run the rest with the Firebase modules replaced. Other components read a plain context (`AccountContext`), so component tests pass a fake account.
- The sign-in page offers email and password (create account and sign in) and an anonymous guest. `src/lib/accounts/messages.ts` turns Firebase error codes into plain messages.
- Ports: `scripts/emulator-config.mjs` has three profiles, each with its own defaults and variable prefix: `EMU_` for `npm run emulators` (Auth 9099, Firestore 8080), `RULES_` for `npm run test:rules` and `E2E_` for `npm run e2e`. The emulator UI is off. The script writes a config file in `.emulator/` from these values, because `firebase.json` has no variables.
- `setAlertsEntitlement` (`src/lib/accounts/entitlement.ts`) is the function the billing webhook calls (docs/adr/0005-billing.md). `firebase-admin` is a runtime dependency since the billing step, because the routes use it.
- Waits end: an account call with no answer after 10 seconds shows a message. For a save or remove the message says the change may have been made. The first auth answer and the first snapshots also have a 10 second limit, after which the page shows a problem instead of loading forever (`src/components/AccountProvider.test.tsx`). Sign out uses the same limit.

## Dependency audit

`npm audit --omit=dev` reports no advisory with `@grpc/grpc-js` pinned to 1.14.7 by `overrides` in `package.json`. Under `firebase` 13.4.0 the installed version was 1.9.16 (`git show 44039c1:package-lock.json | grep -A1 '"node_modules/@grpc/grpc-js"'`), which had two high advisories. `npm audit` (with dev dependencies) still lists moderate advisories in `@opentelemetry/core`, `glob`, `minimatch` and `uuid`. They come through `firebase-tools`, which runs only on the developer machine and in CI to start the emulators, and no fix is applied in this step. Rerun `npm audit` to see the current list.

## Consequences

- The rules and the TypeScript model state each limit twice. `tests/rules/rules.test.ts` writes documents built by the model code to the emulator, so a limit that drifts apart fails a test, and `model.test.ts` checks each limit from the TypeScript side.
- Firestore rules count characters, so the longest title and company that the posting schema allows (200 and 120 characters, also with euro signs and emoji) pass the rules (`tests/rules/rules.test.ts`).
- The emulators need JDK 21. The CI workflow puts it on the path and prints `java -version` before the emulators start. The first run downloads the emulator file once. The emulator scripts pass `--non-interactive`.
- Signing out as a guest loses that guest's saved items, because a guest has no email or password to sign in again.
- Passwords exist only in the Auth emulator and are lost when it stops. Saved items are lost the same way, because no emulator data is exported.
- Bundle size with accounts off is not measured.
- The billing webhook calls `setAlertsEntitlement` (docs/adr/0005-billing.md). `src/lib/accounts/entitlement.test.ts` lists the source files that name the flag: the data model, the writer, the store, the provider and the billing code.
