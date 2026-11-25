# ADR 0004: Accounts

## Problem

A signed-in user needs to keep saved postings and saved searches between visits. Some data, the alerts entitlement, must not be writable by the user it belongs to. All of this has to run on a laptop with no real Google project and no outside calls.

## Constraints

- Only the Firebase Emulator Suite runs, with the demo project id `demo-postings-search`. A project id that starts with `demo-` is made for emulators and is not tied to a real project. No real project, no sign-up, no login.
- The search keeps working when accounts are not set up: with `NEXT_PUBLIC_USE_EMULATORS` unset the account bar, Save buttons and the Saved page are hidden (`src/components/AccountBar.test.tsx`, `src/components/SaveButton.test.tsx`, `src/components/SearchApp.test.tsx`), and `/signin` and `/saved` give the 404 page.
- Every write shape is checked in the security rules, not only in the browser code (`tests/rules/rules.test.ts`).
- Every wait on the emulators ends: an account call with no answer after 10 seconds shows a message (`src/lib/accounts/timeout.test.ts`).
- Emulator ports come from environment variables, so the local check and CI can run side by side (`scripts/emulator-config.test.mjs`).
- Only test users made up for the tests: email addresses end in `example.test` (see DATA.md).

## Options

Auth and storage:

- The Firebase Emulator Suite, with the client SDK in the browser and the Admin SDK on the server. Chosen. The rules language and the emulator run offline, and the same rules file is the thing the tests load.
- Own auth in this repo: password storage, sessions and reset flows would all be code and tests here, which is more than a saved-items feature needs.
- NextAuth with a database: needs a user store as a service in this repo, next to Elasticsearch and Redis.

Where the entitlement lives:

- A field on a user document: a user who can edit their own document could edit the field, unless the rules also guard single fields.
- Its own document, `users/{uid}/entitlements/alerts`, with no client write rule at all. Chosen. The rules have no `allow write` for it, so the only writer is the Admin SDK, which does not go through rules. `tests/rules/rules.test.ts` checks that a client create, update and delete are denied even for the owner, and that a write through the Admin SDK works.

Limit on saved items:

- A counter document updated in the same write: a rule would have to read and check it, and the client would have to update two documents in one batch.
- Fixed slot ids for saved searches, `s1` to `s20`. Chosen. The rules accept only those ids, so at most 20 saved searches exist per user, and the client takes the first free slot (`src/lib/accounts/model.test.ts`, `tests/rules/rules.test.ts`).
- Saved postings have no count limit. The document id is the posting id, so each posting is saved once, and rules cannot look into the search index to check that the id exists. The id must match the posting id pattern and each document is small.

## Choice

Data model, in `src/lib/accounts/model.ts` (types, limits, paths) and `firestore.rules`:

| Path | Keys | Who writes |
| --- | --- | --- |
| `users/{uid}/savedPostings/{postingId}` | `postingId` (equals the document id), `title` (1 to 200), `company` (1 to 120), `savedAt` (server time) | the owner |
| `users/{uid}/savedSearches/{s1 to s20}` | `name` (1 to 60), `query` (0 to 8000), `savedAt` (server time) | the owner |
| `users/{uid}/entitlements/alerts` | `active`, `updatedAt` (shape is set by `setAlertsEntitlement`) | the Admin SDK only; the owner can read it |

- The rules allow exactly these keys (`hasOnly` and `hasAll`), check each type and size, and require `savedAt` to equal the request time, so a client cannot choose it. Any other path is denied, also for the owner. Another user and a signed-out visitor can read and write nothing.
- The 8000 character limit on `query` covers the longest address the search page can build. `src/lib/accounts/model.test.ts` has a property test and a worst-case test for it.
- A saved search stores `canonicalQuery`: the same URL reader as the search page, with the page set to 1. A stored query is cleaned again when it is read, so a document written by hand cannot add parameters to the link on the Saved page.
- `AccountProvider` is the only component that talks to Firebase. Other components read a plain context (`AccountContext`), so component tests pass a fake account.
- The sign-in page offers email and password (create account and sign in) and an anonymous guest. `src/lib/accounts/messages.ts` turns Firebase error codes into plain messages.
- Ports: `scripts/emulator-config.mjs` has three profiles, each with its own defaults and variable prefix: `EMU_` for `npm run emulators` (Auth 9099, Firestore 8080), `RULES_` for `npm run test:rules` and `E2E_` for `npm run e2e`. The emulator UI is off. The script writes a config file in `.emulator/` from these values, because `firebase.json` has no variables.
- `firebase-admin` is a development dependency in this step. It is used by the rules test and `setAlertsEntitlement` is the function that the billing step is planned to call from the webhook.

## Consequences

- The rules and the TypeScript model state each limit twice. `tests/rules/rules.test.ts` writes documents built by the model code to the emulator, so a limit that drifts apart fails a test, and `model.test.ts` checks each limit from the TypeScript side.
- Firestore rules count characters, so the longest title and company that the posting schema allows (200 and 120 characters, also with euro signs and emoji) pass the rules (`tests/rules/rules.test.ts`).
- The emulators need a JDK. The check was run with JDK 21. The first run downloads the emulator files.
- Passwords exist only in the Auth emulator and are lost when it stops. Saved items are lost the same way, because no emulator data is exported.
- The client SDK is in every page bundle, also when accounts are off. No measurement of its size was made.
- Billing is planned for a later step: a signed webhook is planned to call `setAlertsEntitlement`. Nothing in the app reads the flag yet.
