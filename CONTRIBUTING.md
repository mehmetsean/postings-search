# Contributing

This is a learning and portfolio project. Outside code contributions are not accepted, so pull requests from outside are closed.

Bug reports are welcome. Open an issue with:

- what you ran (the exact command),
- what you expected,
- what happened, with the error text.

Do not put private data in an issue. For a security problem, follow [SECURITY.md](SECURITY.md) and report it privately.

To check a change locally, run `npm ci`, then `npm run lint`, `npm run typecheck` and `npm run test`. `npm run check` runs everything and needs Docker and a JDK.
