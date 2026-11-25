# ADR 0003: Search UI

## Problem

The search page needs a place for its state (query, filters, page), a rule for when to call the API, a rule for what to do with a slow older answer, and a way to style it.

## Constraints

- Reload and the back button must restore a search.
- An older answer must never replace a newer one.
- Every control works with the keyboard, and the page has no horizontal scroll at 390 pixels, also with a 40 character skill chip, a 200 character query, the error state, a posting page and the 404 page (the overflow tests in `e2e/search.spec.ts`).
- Few dependencies, and parts that one person can explain.
- Highlighted text must never be inserted as HTML.

## Options

State:

- Component state only: simple, but reload and the back button lose the search, and a search cannot be linked.
- A state library (Redux, Zustand and similar): one more dependency to hold the nine search fields that the URL already carries.
- The URL query string as the only state, read with `useSearchParams`: the page has one source of truth, and reload, back and links work without extra code. Chosen.

When to call the API:

- On every key press: simple, but sends a request per character.
- A debounce of 250 ms after the last key, plus Enter for an immediate search. Chosen. Other delays were not measured.
- Search only on Enter: no wasted requests, but it is not "results as you type".

Slow older answers:

- Ignore the problem: a slow answer for an older query can replace a newer one.
- Abort the older request with `AbortController`, and also drop any answer whose request is no longer the current one. Chosen. The second part covers a fetch that ignores the abort. A request with no answer after 10 seconds is aborted and shows the error state (`src/lib/ui/loader.test.ts` with a fake clock).
- A request counter instead of abort: drops the old answer, and the old request is not cancelled.

Typing and history:

- Push a history entry for every debounced change: the back button steps through every typed word.
- Replace the entry while typing, and push for Enter, Escape, chips, sort and paging. Chosen. Back goes to the last deliberate action. The cost is that a typed query is not a separate back step.

Styling:

- A UI component library: adds a dependency, and the design tokens already exist in `src/app/design.css`.
- Plain CSS with the tokens. Chosen.

Filters on a phone:

- Always show them: they fill the first screen at 390 pixels.
- A button with `aria-expanded` that shows and hides the panel below 48rem, with the button hidden above that width. Chosen. A native `details` element cannot stay open by CSS alone, so it would need script to open on wide screens.

Posting page:

- Read the fixture file on the server: the page then shows the file, not the indexed data.
- Read the document from Elasticsearch by id on the server, after checking the id against the posting id pattern. Chosen. A missing or invalid id gives a 404 page titled "Posting not found". A missing index or any other Elasticsearch error shows the error page instead, so a broken index never looks like a missing posting.

## Choice

- `src/lib/ui/state.ts` reads and writes the query string. It drops values the API would reject, so every page built from a URL gives an API call that passes the API parser. It lowercases `q` before it cuts it at 200 characters, in the same order as the API parser, because a lowercase form can be longer (`İ` becomes two characters). Property tests in `src/lib/ui/state.test.ts` check this with any text up to 250 characters of full Unicode. The page size of 10 is fixed in code and is not part of the URL.
- `src/lib/ui/loader.ts` has the request loader (abort, a 10 second limit and a guard on the answer) and a small debounce, both with no React in them, so a fake clock and a fake fetch test them.
- `src/components/SearchApp.tsx` is the one client component with state. The filters and result items are plain components. The page, layout and posting page are server components. The loading flag is derived, not set: it is true when the key (query plus retry count) of the last answer differs from the current key.
- Highlight segments are rendered as React text, with `mark` elements for marked pieces. No HTML string is built.
- The posting page passes the search back in a `from` value and rebuilds the back link through the same URL reader, so a changed `from` can only produce known parameters.
- The browser tests start their own server (port from `E2E_PORT`), load the index `postings-e2e` and use Redis database 2, because 60 requests a minute per address is a real limit that a long test run would reach.

## Consequences

- The remote and seniority facets are counted without their own filter, so a user can switch to another value. The skills facet keeps every filter, because chosen skills narrow the result further. The query side is described in the spec.
- The back button skips the words typed before an Enter or a chip click. Tests in `e2e/search.spec.ts` check back after a chip click.
- Paging beyond the last page shows "Page N is past the last page" and a link to page 1, because the API returns no hits there.
- A paging link moves focus to the result status line, so the new page starts at the top of the results and a screen reader hears the count.
- After a failed search the filter chips keep the values of the last good answer, so a user can still change a filter. They show no counts then, because the counts belong to an older search.
- Component tests mock `next/navigation`, so the Playwright tests are the check that the real router and the URL agree.
- The skip link and the focus ring use the design tokens, and `e2e/keyboard.spec.ts` checks the ring width.
