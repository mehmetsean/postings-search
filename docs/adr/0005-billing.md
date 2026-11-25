# ADR 0005: Billing

## Problem

A signed-in user can switch on an alerts plan. The plan has to start a checkout, and a paid checkout has to set the entitlement flag that only the Admin SDK can write (docs/adr/0004-accounts.md). All of it has to run on a laptop with no Stripe account, no Stripe CLI and no outside calls.

## Constraints

- Checkout runs against stripe-mock v0.206.0, pinned by digest in `docker-compose.yml`. The stripe-mock README says it is stateless: it validates what a request sends and returns fixture based responses (https://github.com/stripe/stripe-mock/blob/v0.206.0/README.md). So it cannot report that a session was paid.
- Events are hand-written synthetic files in `data/stripe-events/`, signed locally with the test secret `whsec_local`. No real account or key is used, and `config.ts` refuses a key or secret that does not start with `sk_test_local` or `whsec_local` (`src/lib/billing/config.test.ts`).
- The webhook is a public URL for anyone who can reach the server, so every request is checked before it changes anything: signature, age, size and shape (`src/lib/billing/handler.test.ts`, `tests/rules/webhook.test.ts`).
- The checkout call is bounded as one: the page waits 20 seconds at most (`checkoutWaitMs` in `src/lib/billing/client.ts`), and the server answers within 15: `handleCheckout` gives the token check 10 seconds and the session 5 (`stripeWaitMs` in `src/lib/billing/config.ts`, also the Stripe client timeout). `src/lib/billing/handler.test.ts` runs the worst case with a fake clock: a token check of 9.999 seconds and a session that never answers get a 502 at 15 seconds.
- The same event can arrive more than once, and two copies can arrive at the same moment.
- Every wait ends: the checkout call, the token check, reading the webhook body and the database write each have a limit, and the page ends its wait for a confirmation with a visible message (`src/lib/billing/client.test.ts`, `src/lib/billing/handler.test.ts`, `src/components/AlertsPanel.test.tsx`).
- Ports come from environment variables (`STRIPE_MOCK_PORT`), so the local check and CI can run side by side.

## Options

Where the entitlement comes from:

- The success redirect. Not chosen. The redirect is a page address, and anyone can type `/alerts?checkout=success` into the address bar, so it proves nothing. `src/components/AlertsPanel.test.tsx` and `e2e/billing.spec.ts` check that the success address alone leaves the plan free.
- Asking Stripe for the session when the user comes back. Not chosen. stripe-mock keeps no state, so the answer would always be a fixture, and the flag would then say nothing about a payment.
- A signed webhook that calls `setAlertsEntitlement`. Chosen. The server holds the secret, the browser never does, and the flag changes only when a signed event arrives.

Replay protection:

- Do nothing, because setting a flag twice gives the same flag. Not chosen. A replay of an old `checkout.session.completed` after a `customer.subscription.deleted` would switch the plan back on.
- Remember event ids. Chosen. One document `billingEvents/{eventId}` is written in the same transaction as the entitlement, so either both exist or neither does. A second document `billingState/{uid}` keeps the newest `created` time applied for that user, in the same transaction. An event with an older time answers `stale`: its id is recorded and the flag stays (`src/lib/billing/record.test.ts`, `tests/rules/webhook.test.ts`). Two parallel deliveries of one event give one `applied` and one `duplicate` (`tests/rules/webhook.test.ts`). The rules deny all client access to `billingEvents` and `billingState`, with an explicit match for each (`tests/rules/rules.test.ts`).
- A timestamp check alone. Not chosen as the only guard: it stops old signatures and leaves a replay inside the window.

Checkout result:

- Return Stripe's own session address. Not chosen. stripe-mock returns a fixed address, and the app has no hosted page to open.
- Return a local path with the session id, and check its shape on both sides. Chosen. The server accepts only `cs_` ids of a safe shape, and the client accepts only the path pattern `/alerts?checkout=success&session=cs_...` before it navigates (`src/lib/billing/client.test.ts` has a property test).

## Choice

- `POST /api/stripe/checkout` needs a Firebase ID token in the `Authorization` header. The Admin SDK checks it, and the user id from the token is the only user id used. The route creates a subscription mode Checkout Session through the official `stripe` client pointed at stripe-mock, with the user id as `client_reference_id` and in the subscription metadata, and with success and cancel addresses built from the configured `APP_ORIGIN`, never from the Host header. The client has no way to name another user.
- `POST /api/stripe/webhook` reads the raw body as a stream (at most 65536 bytes, else 413 as soon as the limit is passed, 400 for a Content-Length that is not 1 to 15 digits, and 408 when the body has not ended after 10 seconds, so with the 10 second write limit the webhook answers within 20 seconds), verifies the `Stripe-Signature` header with `Stripe.webhooks.constructEvent` and a 300 second tolerance (else 400 with only `bad_signature` in the body, and the reason in the server log). The age is the current time rounded down to whole seconds minus the stamp, and it must be from minus 300 to 300. In clock time that accepts a stamp up to 300.999 seconds old and up to 300 seconds ahead. A header with more than one `t` entry, or a `t` value that is not 1 to 15 digits (leading zeros are allowed), is rejected, so the stamp the app checks is the one that was signed. Stripe documents a default tolerance of 5 minutes between the timestamp and the current time (https://docs.stripe.com/webhooks). The app adds its own check for a timestamp more than 300 seconds ahead in `src/lib/billing/webhook.ts`, so it does not rely on the library for that side (`src/lib/billing/webhook.test.ts`), maps the event with a zod schema (`src/lib/billing/events.ts`) and applies it in one transaction (`src/lib/billing/record.ts`).
- Mapping: `checkout.session.completed` in subscription mode with a paid status and a safe user id switches the flag on. `customer.subscription.deleted` with a safe user id in its metadata switches it off. Live mode events and every other type get 200 and no write. A signed body of the wrong shape gets 400.
- Admin access is local only: the Admin SDK is created only when `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST` point at 127.0.0.1 or localhost and the project id starts with `demo-` (`src/lib/billing/guard.test.ts`).
- Module boundaries: `lib/billing/config` (settings from the environment), `webhook` (signature), `events` (mapping), `record` (transaction), `handler` (both routes with every service passed in), `services` (the only file that creates the Stripe and Admin SDK clients), `client` (browser side call), `samples` (synthetic events and signing), `route` (404 when accounts are off, 405 for other methods). `app/api/stripe/*/route.ts` are thin wrappers.
- `firebase-admin` moves from a development dependency to a runtime dependency, because the routes use it.
- Complexity: each request does a constant number of reads and writes, so the cost does not grow with the number of users or events. `billingEvents` grows by one document per applied event, and nothing removes old ones.

## Consequences

- stripe-mock returns fixed canned objects, keeps no state and does not send webhooks. The checkout test checks the id shape and the error paths, not a payment. The events are posted by `sendEvent` in `src/lib/billing/samples.ts` (and by `npm run send-event`).
- The events are written by hand in the shape of Stripe events. They can differ from real ones, and the code has never run against a real Stripe account.
- Order uses the `created` time of the event, which has whole seconds. Two events for one user in the same second are applied in arrival order. A clock problem on the sender side could mark a good event stale. The sample sender stamps each event with the current time, so the README steps can turn alerts on, off and on again (`tests/rules/webhook.test.ts`).
- The database write has a 10 second limit. A write that finishes after the limit still lands, the caller already got 500, and a retry of the same event answers `duplicate` (`src/lib/billing/handler.test.ts`).
- Other subscription states (past due, paused, a changed plan) and refunds are not handled.
- Checkout never opens a Stripe page, so the card form is not part of this repository.
- `billingEvents` and `billingState` documents are never deleted.
- The entitlement is read live by the browser, so the page changes when the webhook writes (`e2e/billing.spec.ts`).
