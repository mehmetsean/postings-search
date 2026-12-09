# Duet notes

One line per decision made without asking.

- 2026-12-09: `src/lib/match/docs.test.ts` reruns the full match evaluation and took 10 to 50 seconds on Linux, over the 5 second default. Branch duet/fix-slow-eval-test gives that one test 60 seconds instead of speeding up the evaluation.
- 2026-12-09: the vitest and @vitest/coverage-v8 dependabot PRs fail apart (exact peer pin). Branch duet/deps-vitest-5.1.2 merges their two lockfile changes and groups the pair in dependabot.yml, rather than regenerating the lockfile.
- 2026-12-09: added CONTRIBUTING.md that repeats the README rule (no outside code, issues welcome). No other repo of the account had one to copy.
- 2026-12-09: the Docker steps (Elasticsearch, Redis, stripe-mock), the emulators and the browser tests were not run here: no Docker daemon. The static demo steps were run (build, serve, the page and the match page answer 200).
- 2026-12-09: the setup-node bump (PR 2) was not run. Its old green run was on the self-hosted runner, where the setup-node step is skipped.
- 2026-12-09: SECURITY.md sends reporters to the "Report a vulnerability" button, but private vulnerability reporting is off for this repo (GitHub API, 9 Dec 2026). Turning it on is a settings change for the owner, so SECURITY.md now also gives the LinkedIn contact that postings-pipeline uses.
- 2026-12-09: the CI run of PR 23 (docs only) timed out in `services.sh up` while pulling the Elasticsearch image. Branch duet/ci-services-timeout pulls the images in a separate step with its own 10 minute limit rather than raising the limit on `up`.
