# Data

## data/fixture/postings.json

- 24 postings, written by hand. All companies, places, salaries and texts are made up, and every url host is example.com or ends with .example, checked in src/lib/fixture.test.ts.
- Synthetic data only. Every record has source "synthetic".
- The shape follows the planned export of a separate synthetic generator that is not public yet, as described by data/schema/posting.schema.json.
- An NDJSON fixture is planned for step 2.
- License: all rights reserved, same as the rest of the repository.
- Salaries are annual amounts by convention, in the currency of the record.
- The salary order rule (salary_min not above salary_max) exists only in the zod schema, not in the JSON Schema file.

Expected counts, counted by hand while writing the file:

- 24 records, ids fx-0001 to fx-0024.
- 3 records with null salaries: fx-0010, fx-0015, fx-0018.
- 2 lead postings: fx-0005, fx-0015.

Check: `npm test` validates every record with the zod schema in src/lib/posting.ts and asserts these counts and ids in src/lib/fixture.test.ts.

## data/schema/posting.schema.json

JSON Schema of one posting record. A test compares its keys, enums, nullable fields and limits with the zod schema.
