# PasteBin

A lightweight, modern paste bin and snippet manager built on Next.js 16 App Router, React 19, Prisma 7, and Better Auth.

## Features

- **Next.js 16 (App Router + Turbopack + Cache Components)** & **React 19** with **React Compiler** enabled
  - Server Components + `React.cache()` Data Access Layer (DAL) for deduplicated server-side data fetching
  - Next.js 16 `'use cache'` + `cacheTag()` for immutable paste rendering with per-request expiration/soft-delete guards
  - Lightweight `proxy.ts` request boundary combining `next-intl` routing and optimistic session checks
- **Typed Server Actions** with `next-safe-action` & `zod` v4
  - Three-tier middleware pipeline (`publicActionClient` → `authActionClient` → `stepUpActionClient`)
  - Client forms powered by `@tanstack/react-form` with Zod Standard Schema validation
- **Authentication & Passkeys** with `better-auth` + `@better-auth/passkey`
  - Email/password (`@node-rs/argon2`), GitHub & Google OAuth, Passkey Conditional UI (`autoFill`), sessionless Passkey signup, and email password reset
  - Pure React 19 RSC Passkey management (`use()` + `<Suspense>` + `useOptimistic()`) with anti-lockout protection
- **Database ORM & Multi-Runtime Prisma CLI** with `prisma` 7 (`@prisma/adapter-pg`)
  - Workspace CLI package `@pastebin/prisma-scripts` (`pastebin-prisma`) with zero third-party dependencies, layered `.env` loading, multi-adapter discovery, and Node / Bun / Deno compatibility
- **Syntax Highlighting** with `shiki` 4
  - Server-only on-demand language highlighting with a zero-runtime static language metadata registry for client components
- **UI & Styling** with **Chakra UI v3**, **Tailwind CSS v4** (CSS-first `@theme`), **Motion**, `react-icons`, and `next-themes`
- **Internationalization** with `next-intl` 4 (`en` & `zh-CN`) and native `Intl` date/time formatting
- **Type-Safe Environment Variables** with `@t3-oss/env-nextjs`
- **Quality & Testing**: TypeScript, ESLint 9 (Flat Config), Prettier, Vitest, Husky v9, lint-staged, Commitlint, and GitHub Actions CI (Node 24 LTS)

## Prerequisites

- **Node.js** `24.x` (LTS)
- **pnpm** (`corepack enable`)
- **PostgreSQL** database

## Environment Variables

Copy `.env.example` to `.env.local` and fill in your values (validated at startup by `env.mjs`):

- **Database**: `DB_ADAPTER=postgresql`, `PG_URL`, `PG_DIRECT_URL` (optional: `PG_POOL_MAX`)
- **Auth**: `BETTER_AUTH_SECRET` (or `NEXTAUTH_SECRET`), `BETTER_AUTH_URL` / `NEXT_PUBLIC_APP_URL`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`
- **Optional**: `RESEND_API_KEY` & `EMAIL_FROM` (for password reset emails), `CRON_TASK_TOKEN` / `CRON_SECRET` (for `/api/task` expired paste cleanup), `NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR`

## Getting Started

```bash
# Install dependencies and generate Prisma client
pnpm install

# Apply database migrations
pnpm db:migrate:dev

# Start the development server (http://localhost:6754)
pnpm dev
```

## Scripts

```bash
pnpm dev                # Start Next.js dev server on port 6754
pnpm build              # Generate Prisma client (prod) & build with Turbopack
pnpm start              # Start production server
pnpm lint               # Run Prettier, ESLint 9, and TypeScript checks in parallel
pnpm fmt                # Format and auto-fix with Prettier and ESLint
pnpm test               # Run Vitest test suite
pnpm db:gen             # Generate Prisma client (development)
pnpm db:migrate:deploy  # Deploy Prisma migrations (production)
pnpm db:status          # Check Prisma migration status
pnpm db:validate        # Validate Prisma schema
```
