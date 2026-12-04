# Box Buddy

Inventory tracking app: label boxes with QR codes, then scan a box to see
what's in it. Vue 3 + Quasar 2 + Vite, shipped as a web app and an iOS app
(Capacitor 7). Backend is Supabase plus AWS Lambdas behind
`https://api.boxbuddy.io`.

The live task list is [`TODO.md`](TODO.md).

## Setup

Use **Node 24**. `@quasar/app-vite` only accepts even-numbered Node majors,
so Node 23 and 25 break `quasar dev`.

```bash
npm install
```

Create `.env.local` in the project root (Quasar inlines every key at build
time; see "Environment variables" below).

## Commands

```bash
npx quasar dev                       # web dev server with hot reload
npx quasar dev -m capacitor -T ios   # iOS on a device, live reload from your Mac
npx quasar build                     # production web build into dist/spa
npx quasar build -m capacitor -T ios --skip-pkg   # iOS build without opening Xcode
npm run lint
npm run format
npm test                             # Vitest unit tests (tests/)
```

For iOS live reload, pick the Mac's LAN IP when asked, then press Run in Xcode
once. The installed app loads from that dev server, so it shows a blank
screen if the server stops or the Mac's IP changes. The iOS project lives in
`src-capacitor/`; there is no root `ios/` folder.

## Environment variables

All go in `.env.local` (never commit it).

| Variable                   | Needed for         | Notes                                                                          |
| -------------------------- | ------------------ | ------------------------------------------------------------------------------ |
| `SUPABASE_URL`             | everything         | `https://<project>.supabase.co`                                                |
| `SUPABASE_KEY`             | everything         | The **publishable** key. Never the secret/service-role key.                    |
| `WEB_BASE_URL` or `DOMAIN` | creating boxes     | Required outside production (see below). `DOMAIN` is the older, bare-host form. |
| `API_BASE`                 | optional           | Defaults to `https://api.boxbuddy.io`.                                         |
| `REVENUECAT_APPLE_API_KEY` | iOS purchases      | RevenueCat public Apple key, `appl_...`.                                       |
| `REVENUECAT_GOOGLE_API_KEY`| Android purchases  | Not used yet.                                                                  |

`GOOGLE_VISION_API_KEY` may still be in older `.env.local` files; nothing
reads it any more.

### Which web URL the app uses

`src/config/app.config.js` resolves one base URL for links and for the
legacy `qr_code_url` column.

- **Production builds** (`NODE_ENV=production`): `WEB_BASE_URL`/`DOMAIN` is
  used only if it's in `ALLOWED_PROD_BASE_URLS` (`https://boxbuddy.io` and
  `https://dev.boxbuddy.io`). Anything else, or nothing, falls back to
  `https://boxbuddy.io` and logs a warning.
- **Everything else**: `WEB_BASE_URL`/`DOMAIN` is used as given. If neither is
  set, creating a box fails with a configuration error.

Printed labels don't depend on this: they always encode
`https://boxbuddy.io/b/<short_id>`, which never changes when a box or its
owner is renamed.

## QR links and access

- `/b/:short_id` resolves through the `get_box_by_short_id` RPC and forwards
  to `/boxes/:display_name/:box_name`. Older labels with the name URL still
  work.
- Signed-out visitors go to `/login` and come back to the box after signing
  in. In the iOS app, `App.vue` handles the same links from `appUrlOpen`.
- `BoxDetailPage` checks `get_box_access_status`: `200` shows the box, `403`
  says the box exists but you don't have access, `404` says it doesn't
  exist.

## More

- `CLAUDE.md`: architecture notes (auth, RLS, credits, Lambdas).
- `backend/Supabase/migrations/`: database schema changes and RLS policies.
- `backend/lambdas/`: source for the `api.boxbuddy.io` Lambdas.
