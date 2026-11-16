# Payment Lambdas (manual AWS deploy)

> New here? Read `docs/payments-flow.md` first — it maps the end-to-end
> purchase flows (Stripe web, RevenueCat iOS), which identifier lives where,
> and the setup order. This file covers deploy mechanics only.

Deliverable source for the `api.boxbuddy.io` payment routes. Like the SQL in
`../Supabase/migrations/`, these are deployed **manually** (AWS Console), not
by CI. Each function is standalone — the small credit-grant RPC call is
inlined in both webhooks rather than shared, so each `index.mjs` can be
pasted/zipped into its Lambda without extra files.

## Functions & routes

| Directory            | Deployed as                | API Gateway route          | Purpose                                 |
| -------------------- | -------------------------- | -------------------------- | --------------------------------------- |
| `payments-checkout/` | `boxBuddyPaymentsCheckout` | `POST /payments/checkout`  | Creates a Stripe Checkout Session       |
| `webhook-stripe/`    | `webhookStripe`            | `POST /payments/webhook`   | Grants credits on paid checkout         |
| `webhook-revenuecat/`| `webhook-revenuecat`       | `POST /webhooks/revenuecat`| Grants credits on native IAP — **route not yet integrated** |
| `identify/`          | `boxBuddyProxyOpenAI`      | `POST /identify`           | Charges credits and identifies objects in a scan |
| `uploads/`           | `boxBuddyUploads`          | `POST /uploads/presign`    | Issues a presigned S3 upload URL for a scan |
| `proxy-auth/`        | `BoxBuddyProxyAuth`        | `/auth/{proxy+}`           | Proxies Supabase Auth (the app no longer calls it) |
| `proxy-supabase/`    | `boxBuddyProxySupabase`    | `/boxes/{proxy+}`          | Proxies box REST calls with the user's JWT |

`POST /webhooks/stripe` also exists in API Gateway but has no integration and
returns 404; it is not the Stripe webhook. Open deploy work is in `TODO.md`;
the T17 route history is in `docs/archive/payments-todo.md`.

Runtime: Node.js 22.x or later; current `@supabase/supabase-js` needs Node 22.
If the function already has `node_modules`, pasting `index.mjs` in the
console is enough. Dependencies per function (install & zip, or use a layer):

- `payments-checkout`: `stripe`, `@supabase/supabase-js`, `@aws-sdk/client-secrets-manager`
- `webhook-stripe`: `stripe`, `@supabase/supabase-js`, `@aws-sdk/client-secrets-manager`
- `webhook-revenuecat`: `@supabase/supabase-js`, `@aws-sdk/client-secrets-manager`
- `identify`, `uploads`: none to install; they use the AWS SDK built into the
  Lambda runtime, so deploy `index.mjs` on its own
- `proxy-auth`, `proxy-supabase`: no dependencies; deploy `index.mjs` on its own

## Prerequisite

Apply `../Supabase/migrations/202607050001_purchase_credit_grant.sql` in the
Supabase SQL Editor **before** deploying the webhooks — they call
`grant_purchased_credits()` (service-role only). Deploy the webhooks before
any end-to-end purchase test, or purchases will "succeed" with no credits
appearing.

## Env vars

Each `index.mjs` header lists its exact env vars. Summary:

- All payment functions and `identify`: `SUPABASE_URL`, `SECRET_ID`
- `identify`, `uploads`: `UPLOADS_BUCKET`; `identify` also takes `OPENAI_MODEL`
- `uploads`: `SUPABASE_URL`, `SUPABASE_ANON_KEY` (token check only)
- `payments-checkout`: `SUPABASE_ANON_KEY` (JWT verification only — deliberately
  **not** the service role key, to keep this internet-facing function
  least-privileged), `WEB_APP_URL`, `STRIPE_PRICE_CREDITS_50/200/600`

## Secrets

Secret values live in Secrets Manager, never in env vars. Each function has its
own secret, named `boxbuddy/<deployed name>`, in the same region as the
function. `SECRET_ID` holds that name. The value is a JSON object:

- `boxbuddy/boxBuddyPaymentsCheckout`: `STRIPE_SECRET_KEY`
- `boxbuddy/webhookStripe`: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
  `SUPABASE_SERVICE_ROLE_KEY` (required to call the grant RPC; never expose this
  key to the frontend)
- `boxbuddy/webhook-revenuecat`: `REVENUECAT_WEBHOOK_AUTH_TOKEN`,
  `SUPABASE_SERVICE_ROLE_KEY`
- `boxbuddy/boxBuddyProxyOpenAI`: `OPENAI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`

`secret-policies/` has one IAM policy per function, limiting its execution role
to its own secret. They assume the default `aws/secretsmanager` KMS key; a
customer-managed key would also need `kms:Decrypt`. A rotated value reaches
running functions within 5 minutes, with no redeploy.

## Gotchas

- **Stripe signature verification requires the raw request body.** The
  handlers decode `isBase64Encoded` payloads; do not add any API Gateway
  mapping template that parses/re-serializes the body.
- Webhooks return **200 for anything that will never succeed on retry**
  (unknown event type, bad metadata, unknown product, anonymous RevenueCat
  user) and **5xx only for real failures** (DB errors), so the stores retry
  exactly when retrying helps.
- Product ids (`credits_50`, `credits_200`, `credits_600`) must stay in sync
  across `src/constants/credits.js`, App Store Connect, RevenueCat, the
  Stripe Prices, and the maps in these handlers.

## Dashboard setup checklist (human-only)

**Stripe** (test mode first): 3 one-time Products/Prices at $4.99 / $14.99 /
$34.99 → price ids into `payments-checkout` env; webhook endpoint
`https://api.boxbuddy.io/payments/webhook` subscribed to
`checkout.session.completed` + `checkout.session.async_payment_succeeded` →
signing secret into the `boxbuddy/webhookStripe` secret.

**RevenueCat**: project + Apple app config; add the 3 products; public Apple
API key → frontend `.env.local` as `REVENUECAT_APPLE_API_KEY`; webhook URL
`https://api.boxbuddy.io/webhooks/revenuecat` with an Authorization header
value (e.g. `Bearer <long random string>`) → the `boxbuddy/webhook-revenuecat`
secret as `REVENUECAT_WEBHOOK_AUTH_TOKEN` (exact string match).

**App Store Connect**: Paid Apps agreement + banking/tax complete (sandbox
products won't load otherwise); 3 **Consumable** IAPs with ids exactly
matching the product ids above, to "Ready to Submit"; sandbox tester signed
in on a real device (simulator IAP is unreliable).
