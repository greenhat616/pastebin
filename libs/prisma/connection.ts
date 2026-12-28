import type { PoolConfig } from 'pg'

export const DEFAULT_LOCAL_PG_URL = 'postgresql://localhost:5432/pastebin'
export const DEFAULT_PG_SCHEMA = 'public'

const PRISMA_ONLY_QUERY_PARAMS = [
  'schema',
  'pgbouncer',
  'connection_limit',
  'pool_timeout',
  'sslaccept'
] as const

export type ResolvePgConnectionOptions = {
  directUrl?: string
  poolMax?: number
  pgSslModeEnv?: string
  strict?: boolean
}

export type ResolvedPgConnectionConfig = {
  poolConfig: PoolConfig
  schema: string
  usingFallback: boolean
}

export function isRemotePostgresHost(rawHostname: string): boolean {
  const hostname = rawHostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
  if (!hostname) return false

  if (
    hostname === 'localhost' ||
    hostname === '::1' ||
    hostname === '0.0.0.0' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.lan')
  ) {
    return false
  }

  // Single-label hostnames (e.g. Docker Compose service names like `postgres` or `db`)
  if (!hostname.includes('.') && !hostname.includes(':')) {
    return false
  }

  // RFC1918 / loopback IPv4 ranges
  const ipv4Match = hostname.match(
    /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/
  )
  if (ipv4Match) {
    const a = Number(ipv4Match[1])
    const b = Number(ipv4Match[2])
    if (a === 127 || a === 10) return false
    if (a === 192 && b === 168) return false
    if (a === 172 && b >= 16 && b <= 31) return false
  }

  return true
}

/**
 * Normalizes a PostgreSQL connection string for Prisma 7's `@prisma/adapter-pg`
 * + `pg.Pool`:
 * 1. Extracts `?schema=<name>` (defaulting to `public`) because `@prisma/adapter-pg`
 *    does not parse Prisma's `schema` query parameter automatically.
 * 2. Strips Prisma-only query parameters (`schema`, `pgbouncer`, `connection_limit`,
 *    `pool_timeout`, `sslaccept`) before passing the URL to `pg.Pool`.
 * 3. Reconciles `sslmode` / remote TLS defaults with libpq & Prisma 5/6 semantics
 *    so managed PostgreSQL hosts (Neon, Supabase, Vercel Postgres, RDS) do not fail
 *    with SQLSTATE `28000` (`P1010 DatabaseAccessDenied`) when `pg` defaults to
 *    plaintext connections.
 */
export function resolvePgConnectionConfig(
  rawUrl?: string,
  options: ResolvePgConnectionOptions = {}
): ResolvedPgConnectionConfig {
  const primary = rawUrl?.trim()
  const direct = options.directUrl?.trim()
  let candidate = primary || direct || ''
  let usingFallback = false

  if (!candidate) {
    if (options.strict) {
      throw new Error(
        'Missing PostgreSQL connection string: set PG_URL (or PG_DIRECT_URL) in environment variables.'
      )
    }
    candidate = DEFAULT_LOCAL_PG_URL
    usingFallback = true
  }

  // Unix domain socket connection strings (e.g. `/var/run/postgresql mydb`)
  if (candidate.startsWith('/')) {
    const poolConfig: PoolConfig = { connectionString: candidate }
    if (typeof options.poolMax === 'number' && options.poolMax > 0) {
      poolConfig.max = options.poolMax
    }
    return {
      poolConfig,
      schema: DEFAULT_PG_SCHEMA,
      usingFallback
    }
  }

  const url = new URL(candidate)
  const schema = url.searchParams.get('schema')?.trim() || DEFAULT_PG_SCHEMA

  const rawConnectionLimit = url.searchParams.get('connection_limit')
  const parsedConnectionLimit = rawConnectionLimit
    ? Number.parseInt(rawConnectionLimit, 10)
    : Number.NaN

  for (const param of PRISMA_ONLY_QUERY_PARAMS) {
    url.searchParams.delete(param)
  }

  const sslMode = url.searchParams.get('sslmode')?.trim().toLowerCase()
  const sslParam = url.searchParams.get('ssl')?.trim().toLowerCase()
  const useLibpqCompat = url.searchParams
    .get('uselibpqcompat')
    ?.trim()
    .toLowerCase()
  const hasCustomCert = Boolean(
    url.searchParams.get('sslrootcert') ||
    url.searchParams.get('sslcert') ||
    url.searchParams.get('sslkey')
  )

  let ssl: PoolConfig['ssl']

  if (sslMode === 'disable' || sslParam === 'false' || sslParam === '0') {
    url.searchParams.delete('sslmode')
    url.searchParams.delete('ssl')
    ssl = false
  } else if (sslMode === 'no-verify') {
    url.searchParams.delete('sslmode')
    ssl = { rejectUnauthorized: false }
  } else if (sslMode === 'require' || sslMode === 'prefer') {
    if (!hasCustomCert && useLibpqCompat !== 'false') {
      // Remove sslmode from URL because pg's ConnectionParameters merges parsed
      // connectionString keys over explicit poolConfig.ssl.
      url.searchParams.delete('sslmode')
      url.searchParams.delete('uselibpqcompat')
      ssl = { rejectUnauthorized: false }
    }
  } else if (
    !sslMode &&
    !sslParam &&
    !hasCustomCert &&
    !options.pgSslModeEnv &&
    isRemotePostgresHost(url.hostname)
  ) {
    ssl = { rejectUnauthorized: false }
  }

  const poolConfig: PoolConfig = {
    connectionString: url.toString()
  }

  if (typeof options.poolMax === 'number' && options.poolMax > 0) {
    poolConfig.max = options.poolMax
  } else if (
    Number.isInteger(parsedConnectionLimit) &&
    parsedConnectionLimit > 0
  ) {
    poolConfig.max = parsedConnectionLimit
  }

  if (ssl !== undefined) {
    poolConfig.ssl = ssl
  }

  return {
    poolConfig,
    schema,
    usingFallback
  }
}
