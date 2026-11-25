# ADR 0007: Resume matching

## Problem

A reader should be able to paste a resume and see which synthetic postings rank highest for it, with the reasons shown. The text is private, so it must stay in the browser. The result should be simple enough to explain line by line, and its quality should be measured instead of claimed.

## Constraints

- The resume text is pasted plain text only. No file upload and no PDF parsing.
- The text must not leave the browser: no request that carries it, no storage, no address bar entry.
- No new dependency, no model download and no server.
- The skill words must be the ones the generator uses for postings, so a resume skill can match a posting skill.
- The score must be a plain formula with named weights, and every part of it must be shown to the user as text.
- The quality number must come from labeled data that anyone can regenerate from a seed.
- The page is part of the static build only. The server build has no copy of the postings file, and the search API does not rank by resume.

## Options

How to read a resume:

- Embeddings of the text and the postings: needs a model file and a vector search. That means a download in the browser or a server, which the constraints rule out. Not chosen.
- A language model that extracts fields: needs a model or a hosted service, and the text would leave the browser with a hosted one. Not chosen.
- Keyword matching against the generator's skill list, with a word boundary rule: no download, and every match can be shown. It misses synonyms and skills outside the list. Chosen.

How to score a posting:

- Count the shared skills only. Simple, and used here as the baseline in the measurement. It ignores how much of the posting is covered, years and level.
- A weighted sum of three parts: the share of the posting's skills that the resume has (weight 0.6), a years fit (0.25) and a level fit (0.15). The weights are named constants in `src/lib/match/score.ts` and are not tuned on data. Chosen.

How to rank:

- Sort all scored postings by score, high first, with the posting id as the tie break, then keep ten. A posting that shares no skill with the resume is dropped, so a resume with no known skill gives an empty list. Chosen.

How to measure quality:

- Build resumes from known postings with a seed, so each resume has one label, the posting it was made from. The resume keeps about three quarters of the posting's skills, adds one to three noise skills, and sometimes has years and a level word that are copied from the posting. Then count how often the label is in the top 1, 5 and 10, with ties sharing credit. Three references run beside the matcher: `share only`, `overlap only` and random order. run beside the matcher: `share only`, `overlap only` and random order. Chosen. It is repeatable from a seed, and it is easy in one way (the resume is built from the posting) and hard in another (many postings list the same skills and cannot be told apart).
- Real resumes with human labels: not available and not allowed in this repository, which holds synthetic data only.

## Choice

- `src/lib/match/resume.ts` reads the text. Skills: each word of the generator's skill list is searched with a case-insensitive pattern that needs a non-letter, non-digit, non-underscore character on both sides, and a space inside a skill matches any run of white space. Years: the largest whole number that is directly followed by `year`, `years`, `yr` or `yrs` (a fraction is dropped, a number above 40 is ignored). Level: the highest of intern, junior, mid, senior, staff and lead that appears as a whole word.
- `src/lib/match/score.ts` scores and ranks. Skill share is matched skills divided by the posting's skills, or 0 when the posting lists none. Years fit is 1 when the resume has at least the years the posting asks for, otherwise 1 minus the gap divided by the asked years, and 0.5 when either side has no number. Level fit is 1 minus the distance in the order intern, junior, mid, senior, staff, lead divided by 5, and 0.5 when either side has no level. The result carries the matched and missing skills and two sentences for years and level.
- `src/lib/match/eval.ts` makes labeled resumes with the generator's random source and counts hits. `scripts/match-eval.ts` runs it on the demo postings and saves the report in `docs/eval/match.txt` (a rerun overwrites it, the date is inside the file). A hit is counted as an expected value: if t postings tie for a score and m places are left at the cut, each gets credit m / t, so the id order does not decide a hit.
- `src/components/MatchPage.tsx` is the page. It loads the demo postings file once (the same file the search page uses), parses and ranks in memory, and keeps the text in component state only. The form has no field name and its submit is handled in the page, so nothing goes to the address bar.

## Complexity

- Reading a resume of c characters is O(c * v) for v skill patterns (33 in the current list, a constant), plus one pass for years and one for level.
- Scoring n postings with k skills each is O(n * k): one set lookup per posting skill. Ranking sorts the scored postings in O(n log n), and the first ten are kept.
- The measurement runs the ranker twice per resume, so it costs O(r * (n * k + n log n)) for r resumes.

## Consequences

- Only the 33 skills of the generator are found. A real skill outside the list, a synonym or a misspelling is not found.
- The largest-number rule for years can read a number that is not a career length, for example a phrase about a past project. The page shows what it read, so the reader can see it.
- The words lead and staff can be read as a level when they mean something else.
- A posting that lists one skill and a resume that has it score the same on skills as a posting that lists five and a resume that has all five. The saved run shows how the matcher compares with the overlap count on the synthetic labels, and that comparison says nothing about real resumes.
- The page works only in the static build. The server build is unchanged.
- Skill words used as plain words (`lean`, `reporting`, `ci`) count as skills, hyphenated and joined forms such as `power-bi` and `powerbi` are not found, and `T-SQL` matches `sql`. These are pinned in `src/lib/match/resume.test.ts`.
- The words lead and staff count as levels even as a verb or a noun, and the highest level word wins.
- Years are the largest number before a year word: a range gives its last number, a spelled out number gives nothing, and `10 years ago` reads as 10.
- The synthetic resumes copy the years and level of their posting, so the matcher's gain over `share only` is easy to get here and may not carry over to real resumes.
- An empty list of postings gives no matches.
- This is not a hiring decision tool. It ranks synthetic postings by keyword overlap.
