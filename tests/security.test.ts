import { Role } from '@/enums/user'
import { sanitizeCallbackUrl } from '@/utils/url'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockGetServerSession, mockRedirect, mockPrisma, mockEnv } = vi.hoisted(
  () => {
    const prismaObj = {
      user: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        create: vi.fn()
      },
      passkey: {
        findMany: vi.fn(),
        count: vi.fn()
      },
      account: {
        findMany: vi.fn(),
        count: vi.fn(),
        upsert: vi.fn()
      },
      session: {
        deleteMany: vi.fn()
      },
      paste: {
        findMany: vi.fn(),
        deleteMany: vi.fn()
      },
      comment: {
        deleteMany: vi.fn()
      },
      $queryRaw: vi.fn().mockResolvedValue([{ role: 1 }]),
      $transaction: vi.fn()
    }

    prismaObj.$transaction.mockImplementation(async (arg: unknown) =>
      typeof arg === 'function'
        ? (arg as (tx: typeof prismaObj) => Promise<unknown>)(prismaObj)
        : Promise.all(arg as Promise<unknown>[])
    )

    return {
      mockGetServerSession: vi.fn(),
      mockRedirect: vi.fn((url: string) => {
        throw new Error(`NEXT_REDIRECT:${url}`)
      }),
      mockPrisma: prismaObj,
      mockEnv: {
        NODE_ENV: 'test' as const,
        DB_ADAPTER: 'postgresql' as const,
        PG_POOL_MAX: 10,
        NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
        NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR:
          'https://cravatar.cn/avatar/{hash}?d=mm&s=500',
        NEXTAUTH_SECRET: 'test-secret-for-unit-tests',
        BETTER_AUTH_SECRET: 'test-secret-for-unit-tests',
        AUTH_GITHUB_ID: 'gh-id',
        AUTH_GITHUB_SECRET: 'gh-secret',
        AUTH_GOOGLE_ID: 'google-id',
        AUTH_GOOGLE_SECRET: 'google-secret',
        CRON_TASK_TOKEN: undefined as string | undefined
      }
    }
  }
)

vi.mock('server-only', () => ({}))
vi.mock('@/env.mjs', () => ({ env: mockEnv }))
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn()
  })),
  headers: vi.fn(async () => new Headers())
}))
vi.mock('next/navigation', () => ({
  redirect: mockRedirect
}))
vi.mock('next/cache', () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn()
}))
vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => {
    const t = (key: string) => key
    t.has = () => false
    return t
  })
}))
vi.mock('@/libs/auth', () => ({
  auth: { api: {} },
  getServerSession: mockGetServerSession
}))
vi.mock('@/libs/prisma/client', () => ({
  appTable: (name: string) => name,
  default: mockPrisma
}))
vi.mock('@/libs/auth/providers', () => ({
  providers: []
}))
vi.mock('@/app/(app)/dashboard/settings/_components/profiles', () => ({
  default: vi.fn((props: unknown) => props)
}))

import { modifyPasswordAction, modifyProfileAction } from '@/actions/user'
import ProfileSection from '@/app/(app)/dashboard/settings/_components/profile-section'
const cronCleanup = vi.hoisted(() => vi.fn())
vi.mock('@/libs/services/tasks/cleanup-expired', () => ({
  cleanupExpired: cronCleanup
}))
vi.mock('@/libs/services/tasks/refresh', () => ({
  retryRefreshes: async () => ({ pending: 0 })
}))
vi.mock('@/libs/services/tasks/snapshot', () => ({
  recordSnapshot: async () => undefined
}))
import { GET as runCronTask } from '@/app/api/task/route'

describe('Security Regression Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockEnv.CRON_TASK_TOKEN = undefined
  })

  describe('Step-up fresh session enforcement (Better Auth freshAge)', () => {
    it('blocks modifyPasswordAction when Better Auth session is stale (> 15 min old)', async () => {
      const staleDate = new Date(Date.now() - 20 * 60 * 1000)
      mockGetServerSession.mockResolvedValue({
        session: { id: 'sess-stale', createdAt: staleDate },
        user: { id: 'user-1', email: 'alice@example.com' }
      })
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
        avatar: null,
        website: null,
        bio: null,
        role: Role.User,
        isSuspend: false,
        deletedAt: null
      })

      const res = await modifyPasswordAction({
        password: 'new-strong-password',
        password_confirmation: 'new-strong-password'
      })
      expect(res?.serverError?.code).toBe('STEP_UP_REQUIRED')
      expect(mockPrisma.account.upsert).not.toHaveBeenCalled()
    })

    it('allows modifyPasswordAction when session is fresh and revokes other sessions', async () => {
      mockGetServerSession.mockResolvedValue({
        session: { id: 'sess-fresh', createdAt: new Date() },
        user: { id: 'user-1', email: 'alice@example.com' }
      })
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
        avatar: null,
        website: null,
        bio: null,
        role: Role.User,
        isSuspend: false,
        deletedAt: null,
        extraFields: {}
      })

      const res = await modifyPasswordAction({
        password: 'new-strong-password',
        password_confirmation: 'new-strong-password'
      })
      expect(res?.data).toEqual({ updated: true })
      expect(mockPrisma.account.upsert).toHaveBeenCalledTimes(1)
      expect(mockPrisma.session.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', id: { not: 'sess-fresh' } }
      })
    })
  })

  describe('Password hash leak prevention', () => {
    it('modifyProfileAction uses explicit select whitelist without password', async () => {
      mockGetServerSession.mockResolvedValue({
        session: { id: 'sess-1', createdAt: new Date() },
        user: { id: 'user-1', email: 'alice@example.com' }
      })
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
        avatar: null,
        website: null,
        bio: null,
        role: Role.User,
        isSuspend: false,
        deletedAt: null
      })
      mockPrisma.user.update.mockResolvedValue({
        name: 'Alice',
        website: 'https://example.com',
        bio: 'Hello'
      })

      const res = await modifyProfileAction({
        name: 'Alice',
        website: 'https://example.com',
        bio: 'Hello'
      })
      expect(res?.data).toEqual({
        name: 'Alice',
        website: 'https://example.com',
        bio: 'Hello'
      })
      const updateArg = mockPrisma.user.update.mock.calls[0][0]
      expect(updateArg.select).toEqual({
        name: true,
        website: true,
        bio: true
      })
      expect(updateArg.select).not.toHaveProperty('password')
      expect(JSON.stringify(res)).not.toContain('$argon2')
      expect(JSON.stringify(res)).not.toContain('password')
    })

    it('ProfileSection queries user with explicit select whitelist excluding password and passes un-awaited passkeysPromise', async () => {
      mockGetServerSession.mockResolvedValue({
        session: { id: 'sess-1', createdAt: new Date() },
        user: { id: 'user-1', email: 'alice@example.com' }
      })
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
        avatar: null,
        website: null,
        bio: null
      })
      mockPrisma.account.findMany.mockResolvedValue([])
      mockPrisma.passkey.findMany.mockResolvedValue([])

      await ProfileSection()
      const queryArg = mockPrisma.user.findUnique.mock.calls.find(
        ([arg]) => !('role' in arg.select)
      )![0]
      for (const [arg] of mockPrisma.user.findUnique.mock.calls) {
        expect(arg.select).not.toHaveProperty('password')
      }
      expect(queryArg.select).toEqual({
        id: true,
        email: true,
        name: true,
        avatar: true,
        website: true,
        bio: true
      })
      expect(queryArg.select).not.toHaveProperty('password')
    })
  })

  describe('Open redirect callbackUrl sanitization', () => {
    it('blocks external URLs, protocol-relative URLs, backslashes, and dangerous schemes', () => {
      const origin = 'https://pastebin.example.com'
      const malicious = [
        'https://evil.com',
        'https://evil.com/dashboard',
        'http://evil.com',
        '//evil.com',
        '///evil.com',
        '/\\evil.com',
        '\\evil.com',
        'javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        'evil.com/path',
        '/\r\nSet-Cookie: x=1',
        ''
      ]
      for (const url of malicious) {
        expect(sanitizeCallbackUrl(url, origin)).toBe('/')
      }
    })

    it('preserves safe in-app paths and normalizes same-origin URLs', () => {
      const origin = 'https://pastebin.example.com'
      expect(sanitizeCallbackUrl('/dashboard', origin)).toBe('/dashboard')
      expect(sanitizeCallbackUrl('/v/abc?tab=1#line-10', origin)).toBe(
        '/v/abc?tab=1#line-10'
      )
      expect(
        sanitizeCallbackUrl(
          'https://pastebin.example.com/dashboard?a=1',
          origin
        )
      ).toBe('/dashboard?a=1')
    })
  })

  describe('/api/task mandatory auth, Comment FK cleanup, and error handling', () => {
    it('returns 401 when CRON_TASK_TOKEN is not configured', async () => {
      mockEnv.CRON_TASK_TOKEN = undefined
      const req = new NextRequest('http://localhost:3000/api/task')
      const res = await runCronTask(req)
      expect(res.status).toBe(401)
      expect(mockPrisma.user.findFirst).not.toHaveBeenCalled()
    })

    it('returns 401 when Authorization header is missing or wrong', async () => {
      mockEnv.CRON_TASK_TOKEN = 'super-secret-cron-token'
      const req = new NextRequest('http://localhost:3000/api/task', {
        headers: { Authorization: 'Bearer wrong-token' }
      })
      const res = await runCronTask(req)
      expect(res.status).toBe(401)
    })

    it('never accepts manual options or cutoff from a scheduled request', async () => {
      mockEnv.CRON_TASK_TOKEN = crypto.randomUUID()
      cronCleanup.mockResolvedValue({ status: 'finish' })
      const req = new NextRequest('http://localhost:3000/api/task', {
        headers: { Authorization: `Bearer ${mockEnv.CRON_TASK_TOKEN}` }
      })
      const res = await runCronTask(req)
      expect(res.status).toBe(200)
      expect(cronCleanup).toHaveBeenCalledWith()
    })
    it('returns 500 instead of swallowing errors on database failure', async () => {
      mockEnv.CRON_TASK_TOKEN = 'super-secret-cron-token'
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      cronCleanup.mockRejectedValueOnce(new Error('private database failure'))

      const req = new NextRequest('http://localhost:3000/api/task', {
        headers: { Authorization: 'Bearer super-secret-cron-token' }
      })
      const res = await runCronTask(req)
      expect(res.status).toBe(500)
      expect(log).not.toHaveBeenCalled()
      expect(await res.text()).not.toContain('private database failure')
      log.mockRestore()
    })
  })
})
