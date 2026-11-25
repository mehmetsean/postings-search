# Data

## data/fixture/postings.json

- 24 postings, written by hand. All companies, places, salaries and texts are made up.
- Synthetic data only. Every record has source "synthetic".
- The shape follows the planned export of a separate synthetic posting generator, as described by data/schema/posting.schema.json.
- License: all rights reserved, same as the rest of the repository.
- Check: `npm test` validates every record with the zod schema in src/lib/posting.ts.

## data/schema/posting.schema.json

JSON Schema of one posting record. A test compares its keys, enums, nullable fields and limits with the zod schema.
