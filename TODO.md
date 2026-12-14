# Box Buddy TODO

_The single live task list. Verified against the code, git, AWS and the live
endpoints on 2026-10-17; updated 2026-11-12. It replaces `TASKS.md`, `docs/payments-todo.md`,
`docs/deep-links-todo.md` and `docs/handoff.md`, which are now in
`docs/archive/`._

Task IDs `T…` (payments) and `DL…` (deep links) carry over from the old docs,
so archived rationale still lines up. Owner tags: **[Claude]** = code or
terminal work; **[You: …]** = dashboard or device work only you can do.

**Monetization is credits only.** Credits are bought as packs (Stripe on
web, Apple IAP via RevenueCat on iOS) and spent on AI identify scans; running
out returns HTTP 402 and shows `OutOfCreditsCard`. There are no subscriptions
or plans, and nothing else is paywalled.

Reference docs (not task lists): `docs/payments-flow.md`,
`docs/deploy-dev-environment.md` (gitignored, so only on your machine).

---

## 0. Waiting on the LLC (decided 2026-12-13)

**Rule:** anything that asks for a legal business entity, EIN, business bank
account or tax form waits until the LLC exists. Filing is planned for early
January 2027. Everything not listed here can go ahead now.

Once the LLC is filed, in this order:

- [ ] **[You]** File the LLC, then get its EIN from the IRS (free, online,
      same day).
- [ ] **[You]** Open a business bank account in the LLC's name.
- [ ] **[You]** Request a D-U-N-S number for the LLC (free through Apple's
      lookup page; can take up to ~2 weeks). Apple needs it to enroll an
      organization.
- [ ] **[You: Apple]** Move the Apple Developer account from individual to
      organization (the LLC), so the App Store shows the LLC as the seller.
      Needs the D-U-N-S number.
- [ ] Then unblock: **T24** (Paid Apps agreement, bank, tax), **T31** (Stripe
      activation), **T32–T34** (Stripe live mode), **T35–T36** (submit IAPs,
      real App Store purchase).
- [ ] **[Claude]** Name the LLC as the operator in the privacy policy
      (`src/pages/PrivacyPage.vue`) and the App Store listing.

- [ ] **T27 [You: RC]** Add the RevenueCat webhook (Integrations →
      Webhooks). Needs a RevenueCat plan that includes webhooks (the account
      has no Pro plan as of 2026-12-14). Required before the first sandbox
      or real iOS purchase: without it, a purchase grants no credits.

Not blocked, can be done now: sandbox tester (T29) and all app work.
Done 2026-12-13: IAP records (T25), RevenueCat project, products,
In-App Purchase key and `appl_` key (T26, T28).

---

## Decided features (from the review list, 2026-10-31)

All **[Claude]** unless tagged; migrations need **[You: Supabase]** to apply,
Lambda or S3 changes need **[You: AWS]** to deploy. In dependency order.

- [x] **[You: Supabase]** Apply the five 2026-10-31 migrations
      (`…0001_box_short_id`, `…0002_box_name_unique_ignore_case`,
      `…0003_change_display_name`, `…0004_box_location`,
      `…0005_box_photos`). Applied 2026-12-03. Claude checked with the
      publishable key: `boxes.short_id`, `location` and `photo_path` exist,
      `get_box_by_short_id` answers, and `change_display_name` exists (anon
      is denied, as intended). Amplify's `box-buddy` app has the catch-all
      `/<*>` → `/index.html` rewrite, so `/b/*` is covered.
- [x] **[You: AWS]** Add an S3 lifecycle rule on the uploads buckets (dev and
      prod) that expires objects after 1 day. Scan uploads are only needed
      for identify; the kept copy lives in Supabase. Done 2026-11-16 by
      Claude: rule `expire-scan-uploads-1d` on both buckets.
- [x] **[You]** Try the new features in the app (~15 min). All five passed
      2026-12-04, after fixes `5e023da`, `c4012fa` and `1527980`:
      1. QR: open a box's QR dialog, scan it with the in-app scanner, and
         open `/b/<id>` in a browser.
      2. Names: create "garage" next to "Garage"; the name field should
         say it's taken.
      3. Display name: change it on the Account page; the header, new boxes
         and box links use the new name, and an old `/b/...` label still
         opens its box.
      4. Photos: scan a photo into a box; check the thumbnail (box page and
         list), the full-size view, and that deleting the box removes its
         file from the `box-photos` bucket.
      5. Location: give two boxes a location (one typed, one picked from
         the suggestions); the list groups them, with "Unsorted" last.
- [x] **[You]** Print a Small label on an Avery 5160 sheet, plus one from
      the iOS app, and scan both. Both printed and scanned 2026-12-04. Web printing places one label at the
      sheet's top-left corner; filling a whole sheet is not built.

## AWS access and secrets (in progress, started 2026-11-01)

Stop using root, and move Lambda secrets to Secrets Manager **before** Claude
gets AWS access. Reading a Lambda's code or config also returns its env vars
in plaintext, so read-only access alone would expose them. About 1-2 hours in
total; Secrets Manager costs about $0.40 per secret per month.

**Where we are (2026-11-16):** done except the real RevenueCat purchase in
step 5 (T30). All secrets are in Secrets Manager, every key root could read
is replaced, and the legacy Supabase keys are disabled (2026-11-16). Claude
works through `boxbuddy-readonly`. Sign in through the access portal
(Dual-stack URL) as `boxbuddy-admin`, never root.

**Three users, one permission set each.** An `aws sso login` token works for
every role assigned to that user, not just the profile that logged in. If one
user held all three, a read-only login could also get admin credentials.

- [x] **[You: AWS]** 1. In Identity Center, create three permission sets
      (policies below), plus two more users, `claude-readonly` and
      `claude-deploy`, each with its own email and MFA. Assign one permission
      set per user on account `792376172274`. Then sign in through the access
      portal as yourself.
      - You → `boxbuddy-admin`: `AdministratorAccess`, 1-hour session. Console
        only; never run `aws sso login` as this user on this Mac. Replaces
        root for this setup.
      - `claude-readonly` → `boxbuddy-readonly`: `ReadOnlyAccess` + its inline
        policy, 8-hour session.
      - `claude-deploy` → `boxbuddy-deploy`: `ReadOnlyAccess` + its inline
        policy, 1-hour session.
- [x] **[You: AWS]** 2. Give Claude these, **names only, never values**:
      - env var names on every Lambda (Configuration → Environment variables)
      - env var names on every Amplify branch, and whether `SUPABASE_KEY` is
        the anon key (read-only access can see these values)
      - the prod uploads bucket's name (the policies assume `boxbuddy-uploads*`)
      - the `/identify` code, plus the code of any other Lambda that isn't in
        the repo and holds a secret
- [x] **[Claude]** 3. Change the Lambdas to read secrets from Secrets Manager,
      and write a policy limiting each Lambda to its own secret. Repo only.
      Done for all four Lambdas with secrets, including `/identify`, now in
      `backend/lambdas/identify/` (`backend/lambdas/README.md` → Secrets;
      policies in `backend/lambdas/secret-policies/`). Tested against local
      fakes only. None of them log a secret. Amplify's `SUPABASE_KEY` is the
      legacy anon key; buckets are `boxbuddy-uploads-dev` and
      `boxbuddy-uploads-prod`, so the `boxbuddy-uploads*` policy blocks apply.
- [x] **[You: AWS]** 4. Move the secrets and deploy the new code, in four
      parts. There's no fallback to the old env vars, so a Lambda returns 500
      until its secret, policy and `SECRET_ID` are all in place.
      - [x] 4.1 Create one secret per Lambda, named `boxbuddy/<function name>`
        in `us-east-2`, as JSON with the keys below. Done 2026-11-12.
      - [x] 4.2 On each of the four execution roles (Lambda → Configuration →
        Permissions → role name), add an inline policy named `read-own-secret`
        from `backend/lambdas/secret-policies/<function>.json`. Done
        2026-11-12.
      - [x] 4.3 `boxBuddyUploads` first: add the env vars `SUPABASE_URL` and
        `SUPABASE_ANON_KEY` (copy both from `BoxBuddyProxyAuth`), paste
        `backend/lambdas/uploads/index.mjs` into the Code tab, **Deploy**,
        then do one scan in the app. It must go before `/identify`, which
        rejects keys not under the caller's user id. Done 2026-11-14; a scan
        worked afterwards.
      - [x] 4.4 For each of the four Lambdas below, set `SECRET_ID` to its
        secret's name and deploy the new code. `boxBuddyProxyOpenAI` is
        `backend/lambdas/identify/index.mjs` alone; the three payment Lambdas
        need zips with `node_modules` (Claude builds them). Do the webhooks at
        a quiet time; Stripe retries on 500. If a function's Code tab already
        has `node_modules` with `stripe` and `@supabase`, pasting `index.mjs`
        is enough; otherwise upload a zip.
        - [x] `boxBuddyProxyOpenAI`: done 2026-11-14, a scan worked.
        - [x] `boxBuddyPaymentsCheckout`: done 2026-11-14 (pasted), checkout
          opened Stripe's page.
        - [x] `webhookStripe`: done 2026-11-15 (pasted), a resent event got 200.
        - [x] `webhook-revenuecat`: done 2026-11-15. A wrong token now gets
          401 (it was 500), so it loads its secret.

      Secret keys per Lambda:
      - `boxBuddyPaymentsCheckout`: `STRIPE_SECRET_KEY`
      - `webhookStripe`: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
        `SUPABASE_SERVICE_ROLE_KEY`
      - `webhook-revenuecat`: `REVENUECAT_WEBHOOK_AUTH_TOKEN`,
        `SUPABASE_SERVICE_ROLE_KEY`
      - `boxBuddyProxyOpenAI` (`/identify`): `OPENAI_API_KEY`,
        `SUPABASE_SERVICE_ROLE_KEY`

      URLs, price ids, `OPENAI_MODEL`, `UPLOADS_BUCKET` and the Supabase anon
      key can stay as env vars. `boxBuddyUploads`, `BoxBuddyProxyAuth` and
      `boxBuddyProxySupabase` hold no secrets (both proxies'
      `SUPABASE_API_KEY` is the legacy anon key, checked 2026-11-08). All seven
      Lambdas are in `us-east-2` (listed 2026-11-08); `payments-checkout` wasn't
      among them.
- [x] **[You: AWS]** 4b. In the `boxbuddy-deploy` permission set, replace the
      inline policy with the updated one below, then choose **Update** on the
      permission set. The old `boxBuddy*` pattern missed `BoxBuddyProxyAuth`
      (capital B). Do this before step 8. Done 2026-11-15; saving
      reprovisioned the account by itself ("Successfully reprovisioned 1 of 1
      accounts"), so no separate **Update** was needed.
- [ ] **[You + Claude]** 5. Test checkout, the Stripe webhook, the RevenueCat
      webhook and a scan. Done 2026-11-14/15 for checkout (opens Stripe), the
      Stripe webhook (a resent event got 200), a scan, and the RevenueCat
      webhook's secret (a wrong token gets 401). A real RevenueCat purchase
      waits for T26-T30.
- [x] **[You: AWS]** 6. Delete the secret env vars, plus any old published
      Lambda versions, because those keep their own copies. Done 2026-11-15.
      Afterwards, both webhooks and `/identify` loaded their secrets (bad
      requests got 400/401, not 500).
- [x] **[You]** 7. Replace the Stripe, Supabase, RevenueCat and OpenAI keys,
      then update the secrets. Earlier root sessions could read the old ones.
      Ask Claude for the Supabase steps first: replacing the wrong key type
      can also break the app's anon key.
      - [x] Stripe secret key: rotated 2026-11-15 (old one expired after 1
        hour), both secrets updated, checkout tested.
      - [x] Stripe webhook signing secret: rolled 2026-11-15 (1-hour overlap),
        secret updated, a resent event got 200.
      - [x] OpenAI key: new service-account key `boxbuddy-identify`, no
        expiry, 2026-11-15; a scan worked. Old key deleted 2026-11-16.
      - [x] RevenueCat webhook token: new random `Bearer …` value saved in
        the secret 2026-11-15; a wrong token still gets 401. Paste the same
        value into RevenueCat at T26.
      - [x] Supabase service role key. Legacy keys can't be rotated, only
        disabled, so retire it by moving the three Lambdas that use it to new
        secret keys. Researched 2026-11-15 (Supabase's API keys discussion,
        github.com/orgs/supabase/discussions/29260): any supabase-js version
        works with the new keys, and `Authorization: Bearer <key>` is still
        accepted when it exactly matches `apikey`, which is how `/identify`
        and the proxies send it. **No code changes needed.** About 30 minutes.
        Progress 2026-11-15: `webhookStripe` already used a secret key,
        `webhook_stripe_key`, that had sat in its env var; replaced with
        `webhook_stripe` (names allow only lowercase and underscores) and the
        old one deleted; a resent event got 200. The first resend timed out
        (cold start at 128 MB / 3 s), so both webhooks are now 256 MB / 10 s.
        `boxBuddyUploads` and `boxBuddyProxySupabase` raised to 10 s on
        2026-11-16.
        1. **[You: Supabase]** Settings → API Keys: create three secret keys,
           `webhookStripe`, `webhook-revenuecat` and `boxBuddyProxyOpenAI`,
           so each can be revoked alone.
        2. **[You: AWS]** Put each in its secret's `SUPABASE_SERVICE_ROLE_KEY`
           (the name stays). Wait 5 minutes, then test: resend a Stripe event
           (200), do a scan.
        3. **[You: Supabase]** On the legacy keys tab, disable **only**
           `service_role` if Supabase allows it (the discussion says anon and
           service_role can be disabled, not clearly whether separately).
           Retest. If it can only disable both, stop: the anon key is used by
           `.env.local`, Amplify's `SUPABASE_KEY`, the iOS build and four
           Lambdas (`BoxBuddyProxyAuth`, `boxBuddyProxySupabase`,
           `boxBuddyPaymentsCheckout`, `boxBuddyUploads`), so all of those
           move to a publishable key first; ask Claude for that plan.
        Progress 2026-11-15: all three Lambdas use new secret keys
        (`webhook_stripe`, `webhook_revenuecat`, `box_buddy_identify`); a scan
        and a Stripe resend work. Supabase can only disable **both** legacy
        keys, so the anon key moves to a publishable key first. No code
        changes: every caller sends the key as `apikey`, and any Bearer
        fallback equals it. The app doesn't use Realtime (whose public
        connections are capped at 24 hours with a publishable key).
        - [x] A. **[You: Supabase]** Copy the publishable key (Settings → API
          Keys; create one if none is listed).
        - [x] B. **[You: AWS]** Swap it into `BoxBuddyProxyAuth`
          (`SUPABASE_ANON_KEY`; delete its `SUPABASE_API_KEY`, which the code
          never reads), `boxBuddyProxySupabase`
          (`SUPABASE_API_KEY`), `boxBuddyPaymentsCheckout` and
          `boxBuddyUploads` (`SUPABASE_ANON_KEY`). Test: open a box, scan,
          start a checkout. Done 2026-11-15; all three work.
        - [x] C. **[You]** `SUPABASE_KEY` in `.env.local` and in Amplify (each
          branch), redeploy. Test web sign-in, box list, a box photo.
          Amplify app `box-buddy` has one branch, `dev`, and `SUPABASE_KEY`
          is set at app level (checked 2026-11-15). Done 2026-11-15: both
          hold the publishable key, and the `dev` build succeeded.
        - [x] D. **[You]** Rebuild the iOS app on your device; test sign-in.
        - [x] E. **[You: Supabase]** Disable the legacy keys; retest A-D.
          Re-enable them if anything breaks. Done 2026-11-16: web, scan,
          checkout, Stripe resend and iOS sign-in all pass.
- [x] **[You: AWS]** 8. Run `aws configure sso` for `boxbuddy-readonly`
      (as `claude-readonly`) and `boxbuddy-deploy` (as `claude-deploy`), with a
      separate SSO session for each. Approve each login in a private window,
      because your normal browser is signed in as you. Then run `aws logout`
      and remove the five root profiles (`default`, `boxbuddy`,
      `boxBuddyProxyOpenAI`, `boxBuddyStripe`, `webhook-revenuecat`), and set
      `AWS_PROFILE=boxbuddy-readonly` for Claude's sessions. Stay logged out
      of `claude-deploy` except for approved deploys: it could deploy code
      that reads a secret when it runs. `aws sso logout` clears every cached
      token, so log `claude-readonly` back in afterwards.
      Done 2026-11-15. The CLI needs the IPv4 portal URL
      (`https://d-9a675e45f6.awsapps.com/start`). The first approval went
      through a window signed in as `boxbuddy-admin`; those cached tokens
      were deleted and the session revoked. `boxbuddy-deploy` was written to
      `~/.aws/config` by hand, so it has no token until the first approved
      deploy (`aws sso login --sso-session claude-deploy --no-browser`). The
      root profiles used `aws login`, not access keys; none had a cached
      session. Old config backed up at `~/.aws/config.bak-2026-11-15`.
      `AWS_PROFILE` is set in `.claude/settings.local.json`.
- [x] **[Claude]** 9. Confirm the split works: with the `claude-readonly`
      token, try to get `boxbuddy-deploy` credentials (should fail), then
      check that `boxbuddy-readonly` can't read a secret value or a scan image.
      Done 2026-11-15: the read-only token gets ForbiddenException for both
      `boxbuddy-deploy` and `boxbuddy-admin`; GetSecretValue and scan-image
      GetObject hit the explicit deny. The account has no root access keys
      and no IAM users, and root MFA is on.
      - [ ] The `kms:Decrypt` deny also hides every Lambda's env vars from
        Claude (Lambda can't decrypt them for the caller). They hold no
        secrets now, so this could be narrowed to allow decrypts via Lambda
        if Claude needs to see config. Fine to leave.
      - [x] Scan uploads are saved as `….jpg.jpg`: `/uploads/presign` keeps
        the extension in `originalName` and adds another. Harmless. Fixed
        and deployed by Claude 2026-11-16 (`5e0e996`). Confirmed 2026-12-03:
        a new scan in `boxbuddy-uploads-dev` ends in a single `.jpg`.
      - [x] **The proxies log tokens.** Counted 2026-11-15 without reading
        the values: `boxBuddyProxySupabase` logged every request's headers,
        so 241 lines hold a user JWT (1-hour tokens, all expired by now).
        `BoxBuddyProxyAuth` logged every Auth response: 38 sign-ins between
        2025-10-06 and 2026-04-15 with access **and refresh** tokens. Refresh
        tokens don't expire on a timer; each is dead once its session
        refreshed, but a session that never refreshed is still live. Log
        groups keep everything forever.
        1. [x] **[Claude]** Both log lines removed in `backend/lambdas/proxy-*`
           (2026-11-15). **[You: AWS]** Paste-deploy both. Done; deployed
           code matches the repo, and new logs hold no tokens.
        2. [x] **[You: AWS]** Delete the log groups `/aws/lambda/BoxBuddyProxyAuth`
           and `/aws/lambda/boxBuddyProxySupabase` (Lambda recreates them). Done 2026-11-15.
        3. [x] **[You: AWS]** Set 30-day retention on the other Box Buddy log
           groups. Done 2026-11-15 (checked).
        4. [x] **[You: Supabase]** Sign out sessions created before 2026-04-16,
           so no logged refresh token still works. Checked 2026-11-15:
           `auth.sessions` has none, so nothing to sign out.
        The app no longer calls `/auth/*` (Supabase Auth goes direct; last
        call 2026-11-09), so that route and Lambda may be removable.
      - [ ] `boxbuddy-uploads-prod` is empty and dev has today's scans, so
        prod `UPLOADS_BUCKET` may point at the dev bucket. Check when going
        live (§5).

After this, T33 and other key swaps update the secrets, not Lambda env vars.

**Policies** (drafted, not yet tested in AWS). Resource names come from the
repo. `boxbuddy-uploads*` assumes the prod bucket follows the dev bucket's
naming; if it doesn't, its block on scan images and its S3 settings won't
apply. DNS and IAM changes are deliberately left out of `boxbuddy-deploy`.

`boxbuddy-readonly` inline policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenySecretValues",
      "Effect": "Deny",
      "Action": [
        "secretsmanager:GetSecretValue",
        "ssm:GetParameter",
        "ssm:GetParameters",
        "ssm:GetParametersByPath",
        "ssm:GetParameterHistory",
        "kms:Decrypt"
      ],
      "Resource": "*"
    },
    {
      "Sid": "DenyUserUploads",
      "Effect": "Deny",
      "Action": ["s3:GetObject", "s3:GetObjectVersion"],
      "Resource": "arn:aws:s3:::boxbuddy-uploads*/*"
    }
  ]
}
```

`boxbuddy-deploy` inline policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenySecretValues",
      "Effect": "Deny",
      "Action": [
        "secretsmanager:GetSecretValue",
        "ssm:GetParameter",
        "ssm:GetParameters",
        "ssm:GetParametersByPath",
        "ssm:GetParameterHistory",
        "kms:Decrypt"
      ],
      "Resource": "*"
    },
    {
      "Sid": "DenyUserUploads",
      "Effect": "Deny",
      "Action": ["s3:GetObject", "s3:GetObjectVersion"],
      "Resource": "arn:aws:s3:::boxbuddy-uploads*/*"
    },
    {
      "Sid": "DenyAmplifyDeletes",
      "Effect": "Deny",
      "Action": ["amplify:DeleteApp", "amplify:DeleteBranch"],
      "Resource": "*"
    },
    {
      "Sid": "DeployLambdas",
      "Effect": "Allow",
      "Action": [
        "lambda:UpdateFunctionCode",
        "lambda:UpdateFunctionConfiguration"
      ],
      "Resource": [
        "arn:aws:lambda:us-east-2:792376172274:function:BoxBuddyProxyAuth",
        "arn:aws:lambda:us-east-2:792376172274:function:boxBuddyProxySupabase",
        "arn:aws:lambda:us-east-2:792376172274:function:boxBuddyProxyOpenAI",
        "arn:aws:lambda:us-east-2:792376172274:function:boxBuddyPaymentsCheckout",
        "arn:aws:lambda:us-east-2:792376172274:function:boxBuddyUploads",
        "arn:aws:lambda:us-east-2:792376172274:function:webhookStripe",
        "arn:aws:lambda:us-east-2:792376172274:function:webhook-revenuecat"
      ]
    },
    {
      "Sid": "DeleteStubLambda",
      "Effect": "Allow",
      "Action": "lambda:DeleteFunction",
      "Resource": "arn:aws:lambda:*:792376172274:function:payments-checkout"
    },
    {
      "Sid": "DeleteDeadApiRoute",
      "Effect": "Allow",
      "Action": "apigateway:DELETE",
      "Resource": "arn:aws:apigateway:*::/apis/*/routes/*"
    },
    {
      "Sid": "UploadsBucketSettings",
      "Effect": "Allow",
      "Action": ["s3:PutLifecycleConfiguration", "s3:PutBucketCORS"],
      "Resource": "arn:aws:s3:::boxbuddy-uploads*"
    },
    {
      "Sid": "ManageAmplify",
      "Effect": "Allow",
      "Action": "amplify:*",
      "Resource": "*"
    }
  ]
}
```

## 1. MVP gaps in the app

- [ ] **[You: Supabase/email provider] + [Claude]** Send auth emails
      (confirm signup, reset password, change email) from Box Buddy, not
      Supabase. Set up custom SMTP (e.g. Amazon SES, Resend, Postmark) with a
      `boxbuddy.io` sender plus SPF/DKIM DNS records, then brand the templates
      under Auth → Email Templates. Also lifts Supabase's built-in email rate
      limit.
      Then turn **Secure email change** back on (Auth → Sign In / Providers
      → Email). It was turned off on 2026-10-27 because the built-in sender
      never delivered the old-address confirmation, leaving changes stuck.

### Requested 2026-12-04

- [x] **[Claude]** Account page (web): style the Delete Account button to
      match Log Out. Done 2026-12-04 (`7e31789`).
- [x] **[You + Claude]** Simplify the add-items workflow: too many clicks.
      Done 2026-12-14 (`7ceec8b`): scan results go straight to the session
      list (no checkbox step); web is upload-only; button says "Scan n photos".
- [x] **[You + Claude]** Mobile add-items workflow looks janky next to the
      web view; improve its UX. Done 2026-12-14 with the simplification above.
- [ ] **[Claude]** Give the account `hello@ngm01.com` unlimited credits.
      Decide how first (e.g. a large grant in `credit_transactions`, or an
      unlimited flag the `/identify` Lambda checks).

### Code review fixes, 2026-10-28 (in progress)

All **[Claude]**, in priority order, one commit each on `dev`. Lambda changes
still need **[You: AWS]** to deploy, and migrations need **[You: Supabase]**
to apply. P0 (user-facing bugs) is done; see Done.

**P1: launch readiness**

- [x] `webhook-revenuecat`: create the Supabase client on first use, so a
      request without auth gets 401 instead of 500. **Code done** with the
      Secrets Manager change, deployed 2026-11-15. Details and your CloudWatch step
      are in §4.
- [ ] `boxBuddyPaymentsCheckout`: take the return origin from the request
      and check it against an allowlist (apex, dev, localhost), falling back
      to `WEB_APP_URL`, so one deploy serves dev and prod. **Code done
      2026-12-04** (`pickReturnOrigin`; extra origins via optional
      `ALLOWED_RETURN_ORIGINS`). Deploy waits for your approval; see §5.
- [ ] `dev` → `main` release: review the diff (about 107 files) and draft
      the PR. Claude opens it only when you say so, and merging is yours;
      see §5 (`ALLOWED_PROD_BASE_URLS`).
- [x] Vitest unit tests for `parseBoxQrUrl`, `getBoxQrValue`,
      `ilikeContains`, `authErrors` and the `app.config` URL rules, and for
      the three Lambda handlers with mocked Supabase and Stripe. Replace the
      no-op `npm test` and run it in CI. The Playwright checks used for P0
      (fake backend, built SPA) could become an e2e suite here too.
      Done 2026-12-04: 45 tests in `tests/unit/` and `tests/lambdas/`
      (checkout and both webhooks; the SDKs are stubbed because Lambda
      `node_modules` are gitignored). `npm test` runs them, and so does CI.
      e2e not started.

**P2: docs and cleanup**

- [x] README: fix the "inventoru" typo, replace the yarn instructions,
      correct the description of how production picks its base URL, and list
      every `.env.local` variable. Done 2026-12-04.
- [x] Remove duplicated helpers (`normalizeTags` ×4, `formatDate`,
      `errorText`, `API_BASE`) and the access-level picker that's copied
      into two pages. Done 2026-12-04: `src/utils/format.js`,
      `src/config/api.config.js`, `src/components/AccessLevelPicker.vue`
      (now keyboard-selectable). `CreditsSheet`'s `formatDate` stays: it
      uses the viewer's locale and a blank for no date.
- [x] Button-style audit (absorbs the "Regularize button styles" review
      item): list every `q-btn` variant in use and propose conventions for
      you to approve. The restyle waits for that. **Proposal ready
      2026-12-04: `docs/button-audit.md`** (74 buttons, 36 variants → 5
      roles). Applied 2026-12-14 (`ad4ec81`).

## 2. Unverified, needs a database or AWS check

- [ ] **[You: Supabase]** Apply
      `backend/Supabase/migrations/202610280001_unique_box_name_per_owner.sql`.
      If any owner already has two boxes with the same name, it stops and
      lists them (`display_name / name (n boxes)`). Rename or delete one of
      each in the app, then run it again. Until it's applied, the app's
      own check is the only guard, and two tabs saving at once could still
      create a duplicate.
- [ ] **[You]** On dev.boxbuddy.io, create a box and check that its
      `qr_code_url` is filled in (Table Editor → `boxes`). It's now sent with
      the `POST /boxes/` insert rather than a separate PATCH. If the API
      Gateway route drops fields it doesn't know,
      the column stays empty. Labels still work then, because
      `getBoxQrValue` rebuilds the URL from the name, but a box made on dev
      would get the viewing site's origin instead of dev's.

- [ ] **[You: Supabase]** Confirm `202606070001_signup_bonus_credits.sql` is
      applied (new users get 20 credits). Without it, new users start at 0
      and can't scan. The file is gitignored, so it's only on your machine.
- [x] **[You: Supabase]** Check whether `items.box_id` has a foreign key to
      `boxes.id`. Yes (`items_box_id_fkey`, now `on delete cascade`); the
      box list counts items in one request since 2026-12-04:
      ```sql
      select conname from pg_constraint
      where conrelid = 'public.items'::regclass and contype = 'f';
      ```
      If it does, **[Claude]** switches the box list's item counts to one
      `boxes?select=id,items(count)` request. Today they're read 1,000 rows
      at a time, because PostgREST embedding needs that foreign key.
- [x] **[You]** Check whether "Your boxes" lists other users' public boxes.
      Answered from the code 2026-12-04: yes (the proxy adds no filter, and
      RLS allows public and shared boxes). `fetchBoxes` now filters on
      `user_id`.
      `fetchBoxes()` doesn't filter by `user_id`, and RLS lets any signed-in
      user read public boxes. Unless the `/boxes/` API Gateway route adds a
      filter, those boxes show up. To test, make a public box as one user,
      then sign in as another. If it appears, **[Claude]** adds the filter.
- [x] **[You: AWS]** Deploy the `/identify` fix (code done 2026-11-08,
      in `backend/lambdas/identify/`, with the step 4 secrets change). The
      deployed version decodes the JWT without checking it, and
      `POST /identify` has no API Gateway authorizer, so anyone could forge a
      token to spend another user's credits. It now checks the token with
      Supabase Auth first. It also crashed with 500 when `freeRetry` was
      sent for an image that had no charge (a `const` was reassigned); that
      case is now billed normally. Deployed 2026-11-14 (step 4.4); the
      live code matches the repo (checked 2026-11-16).
- [x] **[You: AWS]** Deploy the `/uploads/presign` fix **before** the
      `/identify` one (code done 2026-11-08, in `backend/lambdas/uploads/`).
      This is step 4.3 under AWS access and secrets.
      The deployed presign has no auth at all (no authorizer either, so anyone
      can upload to the bucket) and puts every upload under `anon/`. It now
      checks the token with Supabase and puts uploads under the user's id;
      `/identify` returns 403 for a key under anyone else's id, including old
      `anon/` keys. Add `SUPABASE_URL` and `SUPABASE_ANON_KEY` (the legacy
      anon key) to `boxBuddyUploads`' env vars, then deploy `index.mjs`.
      Presigned PUTs can't cap file size; the 1-day lifecycle rule above
      limits what an abusive upload costs.
- [ ] `freeRetry` is otherwise enforced: it's free only when an `identify`
      charge for the same user and key exists, so retries of an
      already-charged image are free without limit. Low risk, because it's
      the same image.
- [ ] **[You: Supabase + AWS]** Commit the backend source that only lives in
      the dashboards, so it can be reviewed and tested like the rest:
      - the base schema for `boxes`, `items`, `user_credits` and
        `credit_transactions` (`supabase db dump --schema-only`)
      - the `/identify` and `/uploads/presign` Lambdas (done 2026-11-08)
      - the two proxies, `BoxBuddyProxyAuth` and `boxBuddyProxySupabase`
        (done 2026-11-15, `backend/lambdas/proxy-auth/` and `proxy-supabase/`)
      - the API Gateway route config for `/boxes/`

      The two checks above can't be answered from the repo without these.
- [ ] **T23 [You]** Two ledger checks on `credit_transactions`:
      - Resend a delivered `checkout.session.completed` from Stripe → Webhooks.
        Expect `"granted": false` and still one `purchase` row.
      - Buy a second pack. Expect two `purchase` rows with different
        `reference_id`s.

## 3. Coming-soon page (PR #34, open)

- [ ] **[You]** Preview it locally, then merge PR #34:
      `cd landing && python3 -m http.server 8777 --bind 127.0.0.1`, open
      `http://127.0.0.1:8777/preview.html`. (Check out `feat/coming-soon-landing`
      first. On `dev`, `landing/` contains only an untracked `preview.html`.)
- [ ] **[You: Supabase]** Apply `backend/Supabase/migrations/202609160001_waitlist.sql`.
      **Confirmed not applied:** `/rest/v1/waitlist` returns 404.
- [ ] **[You: AWS]** Deploy it as its own Amplify app (steps are in the PR
      description). Paste `landing/amplify.yml` into that app's build settings,
      or it builds the whole SPA from the root `amplify.yml`. No such app
      exists yet.

## 4. iOS payments (RevenueCat, sandbox)

Start T24/T25 early because they wait on Apple.

- [ ] **T24 [You: ASC] — waits on the LLC (section 0)** Sign the Paid Apps agreement and complete
      banking/tax.
- [x] **T25 [You: ASC]** Create 3 consumable IAPs: `credits_50`, `credits_200`,
      `credits_600` at $4.99 / $14.99 / $34.99. Get each to "Ready to Submit".
      Created 2026-12-13 under the app "Box Buddy: Storage Inventory"
      (bundle `com.boxbuddy.app`).
- [ ] **T25b [You + Claude]** Add a review screenshot of the Credits sheet
      to each of the 3 IAPs (App Store Connect → the IAP → Review
      Information), plus the note "Consumable credits; 1 credit = 1 AI
      item-identification scan." Needed before submitting the app (T35).
- [x] **T26 [You: RC]** Create the RevenueCat project and iOS app, add the 3
      products, and copy the public Apple key (`appl_...`).
- [ ] **T27 [You: RC] — later (section 0)** Set the webhook URL to
      `https://api.boxbuddy.io/webhooks/revenuecat`, with the Authorization
      string from T16.
- [x] **T28 [Claude]** Done 2026-12-13: key in `.env.local`, iOS build bundles it.
      Add `REVENUECAT_APPLE_API_KEY=appl_...` to `.env.local`
      and rebuild iOS. **This is the cause of the
      `Missing RevenueCat API key for platform: ios` error.** `.env.local`
      doesn't have the key. No config change is needed: Quasar inlines every
      `.env.local` key.
- [x] **[Claude] + [You: AWS]** `POST /webhooks/revenuecat` returns **500**
      on an empty unauthenticated request. It should return 401. Likely
      cause: the handler creates its Supabase client when the module loads,
      so a missing `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY`, or an
      unbundled `@supabase/supabase-js`, crashes the Lambda before the auth
      check runs. **[Claude]** will create the client on first use so
      unauthenticated requests always get 401. **[You: AWS]** Check the
      `webhook-revenuecat` CloudWatch logs to confirm the cause, then
      redeploy. Do this before T30. Fixed 2026-11-15: no token and a wrong
      token both get 401.
- [ ] **T29 [You: ASC]** Create a sandbox tester and sign in on a real device.
- [ ] **T30 [You]** Buy a pack on the device and confirm the credits arrive.

## 5. Production go-live

- [ ] **T31 [You: Stripe] — waits on the LLC (section 0)** Activate the
      account for live payments, as the LLC. It has a waiting period, so do
      it as soon as the EIN and bank account exist.
- [ ] **T32 [You: Stripe]** In live mode, repeat the products, prices and
      webhook (`/payments/webhook`). Collect `sk_live_`, 3 live `price_` ids
      and the live `whsec_`.
- [ ] **T33 [You: AWS]** Swap the env values on `boxBuddyPaymentsCheckout`
      (secret key + 3 price ids) and `webhookStripe` (secret key + webhook
      secret).
- [ ] **[You: AWS]** Reset `WEB_APP_URL` on `boxBuddyPaymentsCheckout`. It's
      currently `https://dev.boxbuddy.io`. Better option **[Claude]**: switch
      the Lambda to an origin allowlist.
- [ ] **[Claude] + [You]** Reconcile `ALLOWED_PROD_BASE_URLS` in
      `src/config/app.config.js`. `main` still lists `test.boxbuddy.io`, while
      `dev` lists `dev.boxbuddy.io`. If they aren't reconciled, production QR
      codes silently fall back to the canonical URL. Merging `dev` into
      `main` fixes this, but `main` is about 107 files behind. **[You]** Say
      when, and Claude will review the diff and open the `dev` → `main` PR.
      Merging it is yours.
- [ ] **[You: AWS]** Point the apex at `main` in Amplify. Don't print QR
      labels until the app owns the apex.
- [x] **[You: AWS]** Add `capacitor://localhost` to the **prod** uploads
      bucket's CORS, the same fix that was applied to `boxbuddy-uploads-dev`
      on 2026-10-17. Done 2026-11-16 by Claude.
- [ ] **[Claude, on approval]** Add `capacitor://localhost` to
      `BoxBuddyAPI`'s CORS `AllowOrigins` (API Gateway `en2q8yrcrg`). Found
      2026-12-04: a standalone iOS build loads no boxes because the
      preflight from that origin gets no allow header. Live-reload dev works
      only because the LAN dev-server origin is listed.
- [ ] **T34 [You]** Make one real $4.99 purchase and confirm the credits land.
- [ ] **T35 [You: ASC]** Submit the IAPs with the next app version.
- [ ] **T36 [You]** Make one real purchase in the App Store build.

## 6. Deep links (gated on the apex being live)

The apex doesn't respond yet, so none of these can run.

- [ ] **DL1 [You: Apple]** Confirm the team ID `6NP9J47X5Y` under Apple
      Developer → Membership. It's what the AASA uses.
- [ ] **DL2 [You: AWS]** Serve `/.well-known/apple-app-site-association` from
      the apex: 200, `application/json`, no auth, and not rewritten to
      `index.html`.
- [ ] **DL3 [You]** Reinstall the app after DL2. iOS caches the AASA at
      install time.
- [ ] **DL4 [You]** Scan a box QR code with the Camera app and confirm it
      opens the app, not Safari.

## 7. Cleanup

- [x] **[You: AWS]** Delete the `payments-checkout` Lambda (a 295-byte stub
      that nothing routes to). Keep `boxBuddyPaymentsCheckout`. Done
      2026-11-16 by Claude.
- [x] **[You: AWS]** Delete the `POST /webhooks/stripe` route. It has no
      integration and returns 404. Done 2026-11-16 by Claude; the
      `$default` stage (what `api.boxbuddy.io` serves) auto-deployed.
- [ ] **[You]** Delete `src/scraps/` (leftover Lambda code). It's gitignored,
      so it only exists on your machine.
- [ ] **[You]** Delete the 30 stale remote branches. Re-checked on
      2026-10-28: all 30 are still on GitHub, and all are merged into `dev`
      or `main`. `feat/credit-pill`'s one extra commit is a merge with no
      changes. `feat/mobile-bottom-nav` (PR #35) is new to this list.
      ```bash
      git push origin --delete codex-dev feat/batch-identify feat/credit-pill \
        feat/credit-store feat/mobile-bottom-nav feat/out-of-credits \
        feat/payments-architecture \
        fix/box-detail-incomplete-try fix/box-list-subscription-destructure \
        fix/credit-store-supabase-direct-2 fix/signup-page-variables \
        fix/store-missing-params-imports \
        $(git ls-remote --heads origin 'codex/*' | sed 's#.*refs/heads/##')
      ```
      Keep `feat/coming-soon-landing` until PR #34 merges.
- [x] **[You: AWS]** Stop using the root account for the CLI. `aws login`
      currently signs in as `arn:aws:iam::792376172274:root`. Steps are in
      "AWS access and secrets". Done 2026-11-15 (step 8).

## 8. Later: Android

- [ ] **DL7 [Claude]** Replace `REPLACE_WITH_RELEASE_CERT_SHA256` in
      `public/.well-known/assetlinks.json` once a release keystore exists.

---

## Done

- [x] Box photos in Supabase Storage (migration `202610310005` still to
      apply, see above). Saving scanned items keeps the newest scan photo
      (compressed to 1280px JPEG) as the box photo, replacing the old one;
      only the owner's scans do. Thumbnails on the box list and box page
      (signed URLs, one batch request for the list), with a full-size
      view. Deleting a box or account removes its photos first (best
      effort). Not yet checked in a browser. 2026-10-31.
- [x] Box locations (migration `202610310004` still to apply, see above).
      Optional free-text location (max 60 chars) on create and edit, with
      suggestions from the user's existing locations (`LocationInput.vue`).
      The box page shows it under the name. Once any box has a location,
      `BoxListPage.vue` groups boxes under collapsible location headers
      (case-insensitive, A–Z, "Unsorted" last); until then the list stays
      flat. 2026-10-31.
- [x] QR dialog rework with label size presets. Small (Avery 5160,
      2⅝×1in), Medium (Avery 5163, 4×2in), Large (4×6in, portrait); "QR
      code only" is a square on the preset's short side. One SVG builder
      (`src/utils/labelSvg.js`) drives the preview, web print, iOS print,
      PNG and SVG. Long names shrink then wrap to 3 lines with an ellipsis.
      The last size is remembered per device. `BoxQrLabel.vue` and
      `QRCodeCanvas.vue` were removed. Rendered all presets in Chrome;
      not yet printed on paper. 2026-10-31.
- [x] Username changes on the Account page (migration `202610310003`
      still to apply, see above). `change_display_name` updates
      `profiles`, every `boxes.display_name` and the auth metadata in one
      transaction; the app then refreshes its session. The form warns that
      bookmarked `/boxes/<name>/...` links break; labels don't. 2026-10-31.
- [x] Box names are unique per owner ignoring case (migration
      `202610310002` still to apply, see above). The app's pre-check stays
      exact; the new index catches case-only clashes and the form shows
      the usual "already have a box" error. URLs keep `%20`. 2026-10-31.
- [x] Stable box-ID QR codes (code; migration still to apply, see above).
      Labels encode `https://boxbuddy.io/b/<short_id>` on the canonical apex
      from any deployment; `/b/:short_id` (`BoxShortLinkPage.vue`) resolves
      via `get_box_by_short_id` (200/403/404, names only on 200) and
      forwards to `/boxes/...`. The in-app scanner and the iOS
      `appUrlOpen` handler accept both forms. The label's printed "ID:" is
      the short id. Renames no longer warn about labels. 2026-10-31.
- [x] Review list decided 2026-10-31; tasks are under "Decided features".
      Closed without work: **Long box lists** ("Create new box" moved to the
      top of `BoxListPage.vue`; location groups cover the rest),
      **Avatars** (initials only; the header avatar is now light blue on the
      primary header), **No spaces in box URLs** (keep `%20`; labels use
      ids). Also fixed: the side drawer no longer scrolls with the page
      (`view="lHh Lpr lFf"`).
- [x] Renaming a box warns that labels already printed for it will stop
      opening it. The warning shows as soon as the name changes. After
      saving, the message offers "Print new label". This only warns: printed
      labels still break on rename until "Normalize QR code URLs" / stable
      box ids is decided. Checked in Playwright. 2026-10-28.
- [x] Scanning (`/uploads/presign`, `/identify`) and Stripe checkout
      (`/payments/checkout`) go through `apiClient`, so a 401 signs out and
      goes to login instead of showing "Identify failed: 401". `apiClient` now
      gets its token from `supabase.auth.getSession()`, which refreshes an
      expired one first, rather than sending the auth store's cached copy.
      That copy can expire while the app is asleep and sign out a valid
      session. The S3 upload stays a plain `fetch`, because the presigned
      URL is its own credential. Checked in Playwright (9 checks, including
      the 402 out-of-credits path); the old code failed 4. 2026-10-28.
- [x] Box and item searches no longer show an older query's results when its
      response arrives last. Each fetch is numbered, and only the newest may
      write results, counts or errors. Signing out and moving to another box
      also drop in-flight fetches. The search spinner stays on until the last
      search finishes. Checked in Playwright with a slow earlier query and a
      fast later one; the old code failed 3 of the 4 checks. 2026-10-28.
- [x] Box creation is one request. `qr_code_url` used to be saved by a
      second PATCH after the insert, and a failed PATCH was only logged,
      leaving the box without one. The URL only needs the display name and
      box name, so it now goes in the POST. Checked in Playwright (one POST
      carrying the encoded URL, no PATCH). 2026-10-28.
- [x] Duplicate box names. `get_box_access_status` resolves a URL with
      `limit 1`, so a second box with the same name couldn't be opened.
      Create and rename now check for a taken name and show it under the
      name field. A Postgres unique violation (`23505`) shows the same
      message. Migration `202610280001` adds the unique index (applying it
      is in §2). Checked in Playwright against a fake backend, and the
      migration run against local Postgres. 2026-10-28.
- [x] Box list item counts were capped at 1,000 rows by PostgREST, so busy
      accounts showed too few items (and 0 for later boxes).
      `countItemsByBox()` now pages through with an exact count. Commit
      `291eeec`, checked in Playwright against a fake backend that caps
      responses at 1,000 rows. 2026-10-28.
- [x] Desktop header account menu ("Hello, [username]", initial avatar,
      Account / Buy credits / Log out); `/account` shows "Logged in as
      [username]". Keyboard navigation in the add-items form (roving-focus
      tag chips, ⌘/Ctrl+Enter to add). Display-name duplicate check: none;
      the one 2025 user without a display name was deleted. Tested
      2026-10-27.
- [x] Friendly auth error messages (`src/utils/authErrors.js`) on login,
      signup, forgot/reset password, resend and account pages; field-level
      display-name errors; duplicate-email detection; resend-confirmation
      shortcut on login. Tested 2026-10-27.
- [x] Auth email links (signup, resend, reset password, change email) go
      through `getAuthRedirectUrl()` and land back in the app; iOS uses the
      web URL. Supabase Redirect URLs allow-list localhost:9000, dev and apex
      (Site URL stays `boxbuddy.io`). `/signup-success` now shows confirmed /
      expired-link states. Tested 2026-10-26.
- [x] Account management on `/account`: change password (re-checks the
      current one), delete account (`delete_own_account` RPC), change email
      (tested 2026-10-27; the page now shows the "confirm the other link" /
      error message from the link and re-reads the user). Signup display-name
      check fixed with a real `profiles` table. Both migrations applied;
      tested 2026-10-22.
- [x] Loading feedback on network actions: spinners, double-submit guards
      and success/failure notifications for box create/delete, box and item
      edit, item delete, searches and saving scanned items. 2026-10-20.
- [x] Removed the subscription/plan scaffolding (plans, subscription and
      paywall stores, `PaywallGate`/`PaywallModal`, `src/billing/`,
      `apiErrors.js`). Credits are the only paywall. 2026-10-20.
- [x] Mobile bottom nav with an in-app QR scanner (`/scan`) that opens the
      scanned box, plus an Account page. PR #35, merged 2026-10-20.
- [x] iOS printing of QR codes and full labels. Commit `7c9444c`, confirmed
      on device 2026-10-18.

## Notes that still matter

- **AWS sessions expire often.** Re-run `aws login`. Every profile uses
  account `792376172274`, and only `default` is us-east-2.
- **Don't trust ticks in old docs.** Payments tasks T13, T14 and T17 were
  ticked while the route pointed at a stub. Verify against AWS.
- **Quasar ignores shell/CI env vars.** `amplify.yml` writes them into
  `.env.local` during `preBuild`.
