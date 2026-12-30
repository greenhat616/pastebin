# Pesto

A lightweight and modern paste bin.

## Features

:yum: Next.js 16 (`App Router` + `Turbopack`) and React 19 with `React Compiler`

- `RSC` (React Server Components) with a `React.cache()` data access layer for deduplicated server-side fetching
- `Cache Components` (`'use cache'` & `cacheTag`) for immutable paste rendering
- `proxy.ts` handles legacy locale redirects and optimistic session checks without network or database access

:globe_with_meridians: I18n with `next-intl` 4 (`en` & `zh-CN`)

:closed_lock_with_key: Auth & Passkeys with `better-auth` and `@better-auth/passkey`

- Email/password credentials hashed with Argon2id (`@node-rs/argon2`), `GitHub` & `Google` OAuth, and email password reset
- Passkey `Conditional UI` (`autoFill`), sessionless Passkey sign-up, and RSC Passkey management

:shield: Typed Server Actions and validation with `next-safe-action` and `zod` v4

- Three-tier action pipeline (`publicActionClient` -> `authActionClient` -> `stepUpActionClient`)
- Client forms powered by `@tanstack/react-form` with Zod validation

:gem: Database ORM with `prisma` 7 and `@prisma/adapter-pg`

- Standalone multi-runtime workspace CLI `@pastebin/prisma-scripts` (`pastebin-prisma`) supporting `Node`, `Bun`, and `Deno` with multi-adapter schema discovery

:atom_symbol: UI with `Chakra UI` v3, `Motion`, `react-icons`, and `next-themes`

:gear: CSS utils with `Tailwind CSS` v4 (CSS-first `@theme`)

:package: Package management with `pnpm` 12 on `Node.js` 24

:zap: Syntax highlight with `shiki` 4

- Server-only on-demand language highlighting with static language metadata for client components

:nazar_amulet: Environment variables providing and validating with `@t3-oss/env-nextjs`

:rainbow: `TypeScript` 6 native support

:policeman: Quality, testing, and CI with `husky`, `lint-staged`, and `commitlint`, checking via `eslint` 9 (Flat Config), `tsc`, `prettier`, and `vitest`

## Installation

Copy `.env.example` to `.env.local` and define your database and auth environment variables before running the app.

It is required by `prisma` to generate the database client and types.

```bash
pnpm i # Install dependencies and generate Prisma client
pnpm db:migrate:dev # Apply database migrations
```

### First administrator

Keep a new installation private until you finish setup. Anyone who registers
first can become the administrator, including through the authentication API.
With no non-deleted users, opening the site redirects to `/auth/signup`.
The Node.js app layout and sign-in, password reset and auth error pages check
this directly in PostgreSQL on both EdgeOne and Vercel. Protected links without
a session cookie first redirect to sign-in. Signup displays the first-admin
prompt without redirecting to itself. API and raw paste routes bypass layouts.
Password, OAuth and Passkey registration share a PostgreSQL insert trigger
that gives the first account role 100 and subsequent accounts role 1.
Use the default PostgreSQL READ COMMITTED isolation for setup. Apply the
migrations because schema push omits the trigger.

On upgrade, the migration promotes the earliest non-deleted, non-suspended
user (breaking ties by ID) only if there is no active administrator.
Stop old scheduled handlers before changing roles. The new cleanup handler
never assigns roles. Demotion or suspension does not restart setup.
Soft-deleting every account reopens setup, so restrict access before doing so.
Each Node.js instance caches only the presence of a non-deleted user for up
to 60 seconds. Empty results and errors are never cached. After the last user
is deleted the navigation prompt may lag by up to a minute, but the database
trigger evaluates each registration immediately.

To verify this flow locally, point `PG_URL` and `PG_DIRECT_URL` at an empty
local database named `pesto_bootstrap_test`, run migrations and build, then
run `node scripts/check-bootstrap.mjs` without other traffic.

### Site settings

Apply migrations before deploying the app. The migration seeds three versioned
settings rows. To preserve password recovery on an existing site with users,
make `RESEND_API_KEY` and `EMAIL_FROM` available to `pnpm db:migrate:deploy`.
Prisma passes only a capability flag to the direct PostgreSQL connection.
Fresh installations start with both mail and CAPTCHA disabled. Running the SQL
directly without the flag also leaves mail disabled. Later migrations do not
resynchronize these settings from the environment.

With admin writes enabled, edit the HTTPS blog link and footer quote visibility
in `/admin/system/display`. Clear the link to use the existing environment fallback.
An empty `HITOKOTO_API_URL` disables quotes even when visibility is enabled.
Display reads fall back to the environment if settings cannot be loaded.
Admin edits invalidate the settings tag and local snapshot. Other instances
can retain a snapshot for up to 60 seconds.

### Transactional email

Choose one server-side `MAIL_PROVIDER` and a verified `EMAIL_FROM` mailbox
(`Name <mailbox>` or a single address). See `.env.example` for the variable
names. Never put credentials in public variables. Set `MAIL_FORCE_OFF=true`
to block all outgoing mail on a deployment, including tests.

| Provider  | Configuration                                                                                                                                                                     |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resend`  | Resend API key. Selected automatically when the provider is unset and both legacy settings are present.                                                                           |
| `aliyun`  | DirectMail key pair and region. Supports cn-hangzhou (default), ap-southeast-1, ap-southeast-2, us-east-1 and eu-central-1. Include the security token for temporary credentials. |
| `ses`     | SES region and key pair. Include the session token for temporary credentials. Verify the sender in the selected region.                                                           |
| `mailgun` | API key, sending domain and region (`us` or `eu`).                                                                                                                                |
| `none`    | Disable delivery. This is the default without existing Resend settings.                                                                                                           |
| `log`     | Local simulation only. No message content, address or link is logged. Production refuses this driver.                                                                             |

Use HTTPS for the production authentication and app origins. Disable link
rewriting and tracking on the sender account. In `/admin/system/mail`, enable
sending, save, verify your email, then send a test. An accepted
request still needs an inbox check. Password reset has a separate switch and
a per-address hourly limit. Requests use a common response delay that covers
the synchronous 2.5-second delivery budget. Reset links expire after 15 minutes.
Disabling mail blocks new sends but does not revoke links already issued.

### Email verification

The migration changes the previous inactive verification default to
`optional` without enabling delivery. With sending enabled, signed-in users
can request a 30-minute link in **Dashboard → Settings**. The default limits
are one request per minute and five per UTC day. With `off`, only admins can
request verification links for their own accounts. Both modes preserve anonymous pastes.

Upgrade all instances before selecting `required_write` in **Admin → System**.
First verify your own address, send a test and confirm it arrived. This mode
disables anonymous publishing and requires verification to create or revise
pastes and Gists, or to post or edit comments. An optional UTC deadline gives
accounts created before activation time to verify. Changing that deadline
preserves the original cutoff. Signing in, reading, deleting and signing out
remain available. Emergency mail shutdown leaves this rule in place. Switch
back to `optional` and disable delivery together if the sender is unavailable.
Allow up to 60 seconds for a policy change to reach other instances.

### Human verification

Use **Admin → System** to enable checks for password sign-up, password
sign-in (including reauthentication), password reset requests and completion,
verification mail, anonymous passkey registration, snippets, Gists and
comments. Upgrade all instances before enabling checks. **Apply recommended
settings** selects password and passkey sign-up, password reset requests
and anonymous snippets. It preserves other selections. Review and save
the result to activate it. No migration enables checks automatically.

Verified users and administrators can be exempted from individual signed-in
publishing checks. This does not override email verification requirements or
deployment-level checks. Revisions include upgrades and rollbacks. Comment
proofs are bound to the paste and the selected reply or edit target. Retries
of a successful comment with the same mutation ID return the visible original
without another challenge.

The browser submits proofs to the same Better Auth hooks as direct HTTP
requests. Anonymous passkey sign-up first exchanges a successful check for
a 120-second HttpOnly cookie. The registration options and completion steps
must use the same browser and WebAuthn challenge. Existing passkey and OAuth
sign-in and adding a passkey to an existing session use their normal flows.

Set `CAPTCHA_PROVIDER=turnstile`, `TURNSTILE_SITE_KEY`,
`TURNSTILE_SECRET_KEY` and `CAPTCHA_ALLOWED_HOSTS` on the server. Use a
comma-separated list of exact hostnames without schemes, ports or wildcards.
Keep the same configuration across instances. The default provider is
`none`. The optional `CAPTCHA_BINDING_SECRET` and `CAPTCHA_RATE_SECRET`
overrides must each contain at least 32 bytes. Otherwise the server derives
separate keys from the authentication secret. `CAPTCHA_REQUIRED_ACTIONS`
can pin comma-separated action names from `libs/settings/schema.ts` except
`login_password`, which requires an audited test.

Run the test on a configured hostname as an administrator. Allow
`https://challenges.cloudflare.com` in the script and frame policies if using
CSP. Use a real key pair for this check. [Cloudflare test responses](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)
omit the action and challenge binding. Production rejects dummy keys.
Only a successful check by the same administrator for the current provider
configuration and policy version can enable password sign-in checks.

Challenges expire in five minutes. Each token gets one attempt. Timeouts
after 2.5 seconds, provider errors and mismatched responses reject the attempt.
The expiry job removes old challenges and rate counters.

### Compact paste storage

Deploy the Prisma migrations first. New single snippets store their UTF-8
bytes directly in the paste row. Gist revisions keep ordered file metadata
and reference SHA-256 blobs scoped to that paste. Files under 128 bytes or
without a size benefit use identity encoding. Others use gzip level 3.
Hard deletion cascades through the manifest and blobs. Soft removal keeps
the full history. Existing JSONB rows remain readable without a rewrite.

For rolling deployments, set `PASTE_STORAGE_LEGACY_WRITES=true` until every
instance can read both formats. Then unset it to enable compact writes. To
stop compact writes, turn it back on and drain instances using the old setting.

Before reverting to an application that only reads JSONB, back up the database
and reserve space for restored snapshots and WAL. With legacy writes enabled
everywhere, use Node 24 and the direct database connection for that schema.
Run `node scripts/restore-paste-json.mjs` to count remaining compact rows.
Add `--apply` to restore one row per transaction, revisions first. Rerun after
interruptions. Verify both counts are zero before deploying the older reader.
Leave the additive schema and original revision blobs in place.

### Revision timeline and expiry cleanup

Run `pnpm db:migrate:deploy` before rolling out the new readers. The file
projection migration adds the current filename array and revision file counts.
It installs triggers for old and new writers, releases the schema locks, then
backfills existing rows. Allow space for updated rows and WAL. To roll back
the application, leave the projections in place. The original JSON snapshots
and timestamps are unchanged.

The timeline loads version headers first. Opening a comparison fetches the
selected revision and its predecessor. Inline comments project only the
historical lines they need, independently of the timeline.

Successful empty scheduled sweeps leave no audit entries. The cleanup status
therefore shows the last recorded run. Scheduled deletions record IDs by
batch and manual deletions retain individual audit entries.

### Client IP and reverse proxies

Keep the origin accessible only through your trusted ingress. On a self-hosted
deployment, strip client-supplied forwarding headers and set one verified
address. Pesto checks `EO-Connecting-IP`, `CF-Connecting-IP`,
`X-Vercel-Forwarded-For`, `X-Real-IP` and `X-Forwarded-For` in that order.
For an appended `X-Forwarded-For` chain only the rightmost hop is used.
With multiple proxies, have the last trusted proxy resolve the client and
replace the header. Address validation alone cannot establish who sent it.

The proxy replaces `X-Pesto-Client-IP` for Better Auth. EdgeOne location
metadata is used for local weather region matching without IP geolocation.

### EdgeOne deployment

Run `node scripts/check-standalone.mjs` after building with
`NEXT_PRIVATE_STANDALONE=true`. It rebundles the proxy with OpenNext and
reserves 1 MiB of the 5 MiB Edge Functions limit for platform code. After
`edgeone makers build`, it also checks the complete local Edge and SSR packages.

### Access controls and suspension

Apply the admin migrations with Prisma before starting the new application.
Each concurrent index is a separate migration and must run outside a transaction
block. Drain old application instances before allowing access changes. Older
versions may continue accepting cached sessions. Keep revoked sessions
deleted and retain audit records when rolling back application code.

The access-change service is server-only. Role and suspension changes require
an admin session issued within the last 15 minutes. Routine settings and
moderation only require an active admin session. The service revokes all sessions for the affected user
and appends the audit record in the same database transaction. The application
database role should have INSERT and SELECT access to the audit table and
sequence usage, with maintenance privileges reserved for the migration role.

For the optional PostgreSQL integration test use an empty migrated local
`pesto_guards_test` or `pesto_full_test` database with no other traffic. Set
`PG_URL` to that database and `TEST_ADMIN_POSTGRES=1`, then run
`pnpm exec vitest run tests/admin-guards.postgres.test.ts`. The isolated test
role needs permission to remove its own fixtures, including audit rows.

## Development

```bash
pnpm dev # http://localhost:6754
```

## Build

```bash
pnpm build
```

## Preview

```bash
pnpm start
```
