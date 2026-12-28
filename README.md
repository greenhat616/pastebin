# PasteBin

A lightweight and modern paste bin.

## Features

:yum: Next.js 16 (`App Router` + `Turbopack`) and React 19 with `React Compiler`

- `RSC` (React Server Components) with a `React.cache()` data access layer for deduplicated server-side fetching
- `Cache Components` (`'use cache'` & `cacheTag`) for immutable paste rendering
- Lightweight `proxy.ts` request boundary combining `next-intl` routing and optimistic session checks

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
