# Data

## data/fixture/postings.json

- 24 postings, written by hand. All companies, places, salaries and texts are made up, and every url host is example.com or ends with .example, checked in src/lib/fixture.test.ts.
- Synthetic data only. Every record has source "synthetic".
- The shape follows the planned export of a separate synthetic generator that is not public yet, as described by data/schema/posting.schema.json.
- License: all rights reserved, same as the rest of the repository.
- Salaries are annual amounts by convention, in the currency of the record.
- The salary order rule (salary_min not above salary_max) exists only in the zod schema, not in the JSON Schema file.

Expected counts, counted by hand while writing the file:

- 24 records, ids fx-0001 to fx-0024.
- 3 records with null salaries: fx-0010, fx-0015, fx-0018.
- 2 lead postings: fx-0005, fx-0015.

Check: `npm test` validates every record with the zod schema in src/lib/posting.ts and asserts these counts and ids in src/lib/fixture.test.ts.

## data/fixture/postings.ndjson

- The same 24 records as postings.json, in Elasticsearch bulk format: an action line (`{"index":{"_index":"postings","_id":"<id>"}}`) and then the document line, 48 lines in all. Converted from postings.json with a one-time Node command; nothing regenerates it.
- The index name in the action line is ignored. The app uses its own index name.
- License: all rights reserved, same as the rest of the repository.

Check: `npm test` loads it with `loadBulk` in src/lib/bulk.ts and asserts that the records equal the ones in postings.json, in src/lib/bulk.test.ts. `npm run test:integration` loads it into Elasticsearch and asserts counts derived by hand from the records.

Two integration tests add one extra synthetic posting in memory (id mx-0001-mixed-case, with a mixed-case skill and a script tag in its description). It is not stored in the repository data files.

## data/demo/postings.json

- 2500 records made by `scripts/generate.ts` with seed 2026 (`npm run generate -- --count 2500 --seed 2026 --out data/demo --format json`). Names, places, salaries and texts come from small word lists in `src/lib/generate/generate.ts`. Company names start with Example, Sample, Demo or Placeholder, and every url host is example.com.
- Synthetic data only. Every record has source "synthetic". Posted dates run from 2026-05-29 to 2026-11-24.
- Between 8 and 9 percent of the records have null salaries, and records for places in the UK and Germany use GBP and EUR.
- License: all rights reserved, same as the rest of the repository.

Check: `npm test` makes records from a seed and validates them with the zod schema (`src/lib/generate/generate.test.ts`). `e2e-static/static.spec.ts` reads this file and counts hits with a plain regular expression scan, and expects the same counts on the page. The file is read by the static build only.

Larger sets (the benchmark uses 100,000 records, seed 42) are generated on demand into a folder outside the repository and are not committed.

## data/schema/posting.schema.json

JSON Schema of one posting record. A test compares its keys, enums, nullable fields and limits with the zod schema.

## Test users

The browser tests create test users on the Firebase Auth emulator. Every email address is made up and ends in `example.test`, the password is a fixed test string in `e2e/helpers.ts`, and the names of saved searches are made up. The emulator keeps no data after it stops, and no user data is stored in this repository. Saved postings keep only the posting id, title and company from the synthetic fixture. License: all rights reserved, same as the rest of the repository.

## data/stripe-events/*.json

- Three events written by hand in the shape of Stripe events: `checkout.session.completed`, `customer.subscription.deleted` and `invoice.paid`. All ids, customers and subscriptions are made up, `livemode` is false, and no real payment or account is behind them.
- The user id inside is a made-up value. `buildEvent` in src/lib/billing/samples.ts replaces it and the event id before an event is sent, and `signBody` signs the text with the local test secret `whsec_local`.
- License: all rights reserved, same as the rest of the repository.

Check: `npm test` reads each file in src/lib/billing/samples.test.ts and checks the type, the `livemode` flag and the id prefix. `npm run test:rules` sends signed events to the webhook route on the emulators.

## Synthetic resumes (made at run time)

- `npm run match-eval` makes 500 short resume texts from the demo postings with a seed (`src/lib/match/eval.ts`). Each text lists skills from the generator's word list, with some years and a level word copied from its posting. They are not stored, and no real resume or person is used.
- The saved result is `docs/eval/match.txt`. License: all rights reserved, same as the rest of the repository.

Check: `src/lib/match/docs.test.ts` runs the same code and compares its table with the saved file.
