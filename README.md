# Pesto

A lightweight and modern paste bin.

## Features

:yum: Next.js 16 (`App Router` + `Turbopack`) and React 19 with `React Compiler`

- `RSC` (React Server Components) with a `React.cache()` data access layer for deduplicated server-side fetching
- `Cache Components` (`'use cache'` & `cacheTag`) for immutable paste rendering
- `proxy.ts` combines first-run routing, locale negotiation and optimistic session checks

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
Password, OAuth and Passkey registration share a PostgreSQL insert trigger
that gives the first account role 100 and subsequent accounts role 1.
Use the default PostgreSQL READ COMMITTED isolation for setup. Apply the
migrations because schema push omits the trigger.

On upgrade, the migration promotes the earliest non-deleted, non-suspended
user (breaking ties by ID) only if there is no active administrator.
Stop old scheduled handlers before changing roles. The new cleanup handler
never assigns roles. Demotion or suspension does not restart setup.
Soft-deleting every account reopens setup, so restrict access before doing so.

To verify this flow locally, point `PG_URL` and `PG_DIRECT_URL` at an empty
local database named `pesto_bootstrap_test`, run migrations and build, then
run `node scripts/check-bootstrap.mjs` without other traffic.

### EdgeOne deployment

Set `NEXT_PUBLIC_APP_URL` at build time to the reachable origin of **this
deployment**, including for previews. In EdgeOne and other non-Vercel
standalone builds the proxy checks
first-run status with an uncached request to `/api/installation` on that origin.
The endpoint returns only a boolean and keeps Prisma in the Node.js function.
Allow that request through any access controls without requiring browser
cookies. Vercel's Next.js 16 proxy runs in Node.js and queries the database
directly. Both providers implement `InstallationStatusProvider` in
`libs/installation-status.ts`. Select providers at build time so Node-only
dependencies stay out of the edge bundle. Keep these reads uncached so first
registration and deletion of the last user take effect immediately.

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
a fresh admin session. The service revokes all sessions for the affected user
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
