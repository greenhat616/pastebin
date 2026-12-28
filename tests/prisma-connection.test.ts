import {
  DEFAULT_LOCAL_PG_URL,
  DEFAULT_PG_SCHEMA,
  isRemotePostgresHost,
  resolvePgConnectionConfig
} from '@/libs/prisma/connection'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockPoolCtor, mockPrismaPgCtor, mockPrismaClientCtor, mockEnv } =
  vi.hoisted(() => ({
    mockPoolCtor: vi.fn(),
    mockPrismaPgCtor: vi.fn(),
    mockPrismaClientCtor: vi.fn(),
    mockEnv: {
      NODE_ENV: 'test' as 'development' | 'test' | 'production',
      PG_URL: undefined as string | undefined,
      PG_DIRECT_URL: undefined as string | undefined,
      PG_POOL_MAX: 10
    }
  }))

vi.mock('@/env.mjs', () => ({ env: mockEnv }))
vi.mock('pg', () => ({
  Pool: class MockPool {
    config: unknown
    constructor(config: unknown) {
      this.config = config
      mockPoolCtor(config)
    }
  }
}))
vi.mock('@prisma/adapter-pg', () => ({
  PrismaPg: class MockPrismaPg {
    pool: unknown
    options: unknown
    constructor(pool: unknown, options?: unknown) {
      this.pool = pool
      this.options = options
      mockPrismaPgCtor(pool, options)
    }
  }
}))
vi.mock('@/generated/prisma/client', () => ({
  PrismaClient: class MockPrismaClient {
    options: unknown
    constructor(options: unknown) {
      this.options = options
      mockPrismaClientCtor(options)
    }
  }
}))

describe('PostgreSQL connection parsing & PrismaPg schema passthrough', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockEnv.NODE_ENV = 'test'
    mockEnv.PG_URL = undefined
    mockEnv.PG_DIRECT_URL = undefined
    mockEnv.PG_POOL_MAX = 10
  })

  describe('resolvePgConnectionConfig()', () => {
    it('extracts custom ?schema and strips Prisma-only query parameters', () => {
      const resolved = resolvePgConnectionConfig(
        'postgresql://user:pass@localhost:5432/pastebin?schema=pastebin_prod&pgbouncer=true&connection_limit=15&pool_timeout=20',
        { poolMax: 8 }
      )

      expect(resolved.schema).toBe('pastebin_prod')
      expect(resolved.usingFallback).toBe(false)
      expect(resolved.poolConfig.max).toBe(8)
      expect(resolved.poolConfig.connectionString).toBe(
        'postgresql://user:pass@localhost:5432/pastebin'
      )
      expect(resolved.poolConfig.ssl).toBeUndefined()
    })

    it('defaults schema to public when ?schema is omitted or empty', () => {
      const omitted = resolvePgConnectionConfig(
        'postgresql://user:pass@localhost:5432/pastebin'
      )
      expect(omitted.schema).toBe(DEFAULT_PG_SCHEMA)

      const blank = resolvePgConnectionConfig(
        'postgresql://user:pass@localhost:5432/pastebin?schema=%20%20'
      )
      expect(blank.schema).toBe(DEFAULT_PG_SCHEMA)
    })

    it('uses connection_limit from URL when poolMax is not provided', () => {
      const resolved = resolvePgConnectionConfig(
        'postgresql://user:pass@localhost:5432/pastebin?connection_limit=25'
      )
      expect(resolved.poolConfig.max).toBe(25)
    })

    it('normalizes sslmode=require and sslmode=prefer to libpq TLS without leaving sslmode in URL', () => {
      for (const mode of ['require', 'prefer', 'no-verify']) {
        const resolved = resolvePgConnectionConfig(
          `postgresql://user:pass@ep-cool.us-east-2.aws.neon.tech/neondb?sslmode=${mode}&schema=app`
        )
        expect(resolved.schema).toBe('app')
        expect(resolved.poolConfig.ssl).toEqual({ rejectUnauthorized: false })
        expect(resolved.poolConfig.connectionString).not.toContain('sslmode=')
      }
    })

    it('preserves strict verification for sslmode=verify-full and sslmode=verify-ca', () => {
      const verifyFull = resolvePgConnectionConfig(
        'postgresql://user:pass@db.example.com:5432/pastebin?sslmode=verify-full&schema=custom'
      )
      expect(verifyFull.schema).toBe('custom')
      expect(verifyFull.poolConfig.ssl).toBeUndefined()
      expect(verifyFull.poolConfig.connectionString).toContain(
        'sslmode=verify-full'
      )

      const verifyCa = resolvePgConnectionConfig(
        'postgresql://user:pass@db.example.com:5432/pastebin?sslmode=verify-ca&sslrootcert=/etc/ssl/ca.pem'
      )
      expect(verifyCa.poolConfig.ssl).toBeUndefined()
      expect(verifyCa.poolConfig.connectionString).toContain(
        'sslmode=verify-ca'
      )
    })

    it('honors explicit sslmode=disable and ssl=false / ssl=0', () => {
      for (const query of ['sslmode=disable', 'ssl=false', 'ssl=0']) {
        const resolved = resolvePgConnectionConfig(
          `postgresql://user:pass@ep-cool.aws.neon.tech/neondb?${query}`
        )
        expect(resolved.poolConfig.ssl).toBe(false)
        expect(resolved.poolConfig.connectionString).not.toContain('ssl')
      }
    })

    it('enables TLS automatically for remote cloud hosts when sslmode is omitted, but not for local/Docker hosts', () => {
      const neon = resolvePgConnectionConfig(
        'postgresql://user:pass@ep-cool-wave.us-east-2.aws.neon.tech/neondb'
      )
      expect(neon.poolConfig.ssl).toEqual({ rejectUnauthorized: false })

      const supabase = resolvePgConnectionConfig(
        'postgresql://user:pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres?pgbouncer=true'
      )
      expect(supabase.poolConfig.ssl).toEqual({ rejectUnauthorized: false })

      for (const localHost of [
        'localhost',
        '127.0.0.1',
        '[::1]',
        'postgres',
        '10.0.0.12',
        '192.168.1.50',
        '172.18.0.2',
        'db.internal'
      ]) {
        expect(isRemotePostgresHost(localHost)).toBe(false)
        const local = resolvePgConnectionConfig(
          `postgresql://user:pass@${localHost}:5432/pastebin`
        )
        expect(local.poolConfig.ssl).toBeUndefined()
      }
    })

    it('falls back to directUrl when PG_URL is missing, and enforces strict mode when both are absent', () => {
      const viaDirect = resolvePgConnectionConfig(undefined, {
        directUrl:
          'postgresql://user:pass@db.neon.tech/pastebin?schema=my_schema&sslmode=require'
      })
      expect(viaDirect.usingFallback).toBe(false)
      expect(viaDirect.schema).toBe('my_schema')
      expect(viaDirect.poolConfig.ssl).toEqual({ rejectUnauthorized: false })

      const devFallback = resolvePgConnectionConfig(undefined, {
        strict: false
      })
      expect(devFallback.usingFallback).toBe(true)
      expect(devFallback.schema).toBe('public')
      expect(devFallback.poolConfig.connectionString).toBe(DEFAULT_LOCAL_PG_URL)

      expect(() =>
        resolvePgConnectionConfig(undefined, { strict: true })
      ).toThrow(/Missing PostgreSQL connection string/i)
    })
  })

  describe('createPrismaClient() adapter integration', () => {
    it('passes extracted schema into PrismaPg(pool, { schema }) and sanitized config into pg.Pool', async () => {
      mockEnv.PG_URL =
        'postgresql://app:secret@ep-demo.us-east-2.aws.neon.tech/pastebin?schema=tenant_a&sslmode=require&pgbouncer=true'
      mockEnv.PG_POOL_MAX = 12

      const { createPrismaClient } = await import('@/libs/prisma/client')
      vi.clearAllMocks()

      createPrismaClient()

      expect(mockPoolCtor).toHaveBeenCalledWith({
        connectionString:
          'postgresql://app:secret@ep-demo.us-east-2.aws.neon.tech/pastebin',
        max: 12,
        ssl: { rejectUnauthorized: false }
      })
      expect(mockPrismaPgCtor).toHaveBeenCalledWith(expect.anything(), {
        schema: 'tenant_a'
      })
      expect(mockPrismaClientCtor).toHaveBeenCalledTimes(1)
    })
  })
})
