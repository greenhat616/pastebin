import { env } from '@/env.mjs'
import { PrismaClient, Prisma } from '@/generated/prisma/client'
import {
  resolvePgConnectionConfig,
  type ResolvedPgConnectionConfig
} from '@/libs/prisma/connection'
import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'

export { resolvePgConnectionConfig, type ResolvedPgConnectionConfig }

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient
}

function connectionConfig() {
  const isBuildPhase =
    process.env.NEXT_PHASE === 'phase-production-build' ||
    Boolean(process.env.SKIP_ENV_VALIDATION)
  return resolvePgConnectionConfig(env.PG_URL, {
    directUrl: env.PG_DIRECT_URL,
    poolMax: env.PG_POOL_MAX,
    pgSslModeEnv: process.env.PGSSLMODE,
    strict: env.NODE_ENV === 'production' && !isBuildPhase
  })
}

// Raw queries must honor the same custom schema as the Prisma adapter.
export function appTable(
  name:
    | 'pastes'
    | 'paste_revisions'
    | 'paste_revision_files'
    | 'content_blobs'
    | 'users'
    | 'weather_daily_cache'
    | 'weather_monthly_usage'
    | 'sessions'
    | 'comments'
    | 'announcements'
    | 'admin_audit_logs'
    | 'captcha_challenges'
    | 'site_settings'
    | 'action_rate_buckets'
) {
  return Prisma.raw(
    `"${connectionConfig().schema.replaceAll('"', '""')}"."${name}"`
  )
}

export const pasteTable = () => appTable('pastes')

export function createPrismaClient() {
  const { poolConfig, schema } = connectionConfig()
  const pool = new Pool(poolConfig)
  const adapter = new PrismaPg(pool, { schema })
  return new PrismaClient({ adapter })
}

/**
 * Base PrismaClient singleton (Prisma 7 + @prisma/adapter-pg).
 * Soft-delete & expiration visibility filtering is enforced explicitly via
 * `visiblePasteWhere()` on user-facing queries so physical cleanup jobs
 * (e.g. `/api/task`) can still perform real `deleteMany()` operations.
 */
const client = globalForPrisma.prisma ?? createPrismaClient()

if (env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = client
}

export default client
