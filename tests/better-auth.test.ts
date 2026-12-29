import { Role } from '@/enums/user'
import { APIError } from 'better-auth/api'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const passkeyRequire = createRequire(
  createRequire(import.meta.url).resolve('@better-auth/passkey')
)
const { base64 } = passkeyRequire('@better-auth/utils/base64') as {
  base64: {
    encode: (data: Uint8Array) => string
    decode: (data: string) => Uint8Array
  }
}

const { mockPrisma, mockEnv, mockFetch } = vi.hoisted(() => ({
  mockPrisma: {
    user: {
      findFirst: vi.fn(async () => ({ id: 'existing' })),
      findUnique: vi.fn(),
      create: vi.fn()
    },
    passkey: {
      count: vi.fn(),
      findMany: vi.fn()
    },
    account: {
      count: vi.fn(),
      findMany: vi.fn()
    }
  },
  mockEnv: {
    NODE_ENV: 'test' as 'development' | 'test' | 'production',
    DB_ADAPTER: 'postgresql' as const,
    PG_POOL_MAX: 10,
    BETTER_AUTH_SECRET: 'better-auth-test-secret-0123456789abcdef',
    BETTER_AUTH_URL: 'http://localhost:3000',
    NEXTAUTH_SECRET: 'better-auth-test-secret-0123456789abcdef',
    NEXTAUTH_URL: 'http://localhost:3000',
    AUTH_GITHUB_ID: 'gh-id',
    AUTH_GITHUB_SECRET: 'gh-secret',
    AUTH_GOOGLE_ID: 'gg-id',
    AUTH_GOOGLE_SECRET: 'gg-secret',
    NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
    NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR:
      'https://cravatar.cn/avatar/{hash}?d=mm&s=500',
    RESEND_API_KEY: undefined as string | undefined,
    EMAIL_FROM: undefined as string | undefined
  },
  mockFetch: vi.fn()
}))

vi.mock('server-only', () => ({}))
vi.mock('@/env.mjs', () => ({ env: mockEnv }))
vi.mock('@/libs/prisma/client', () => ({ default: mockPrisma }))
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
  cookies: vi.fn(async () => ({
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn()
  }))
}))

import { buildUserAvatarUrl } from '@/libs/auth/avatar'
import {
  assertCanDeletePasskey,
  betterAuthInstance,
  createBetterAuth,
  resolveAuthSecret
} from '@/libs/auth/better-auth'
import { sendPasswordResetEmail } from '@/libs/auth/email'
import {
  buildSocialProvidersConfig,
  getEnabledOAuthProviderMap,
  getEnabledOAuthProviders
} from '@/libs/auth/oauth'
import { hashPassword, verifyPassword } from '@/libs/services/users/user'
import { proxy } from '@/proxy'

describe('Phase 3: Better Auth 1.7.32, Passkey Migration, Anti-lockout, Proxy & Stack Cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockEnv.NODE_ENV = 'test'
    mockEnv.RESEND_API_KEY = undefined
    mockEnv.EMAIL_FROM = undefined
  })

  describe('Expand-Verify-Contract SQL invariants & Base64 newline stripping interop', () => {
    it("uses replace(encode(..., base64), E'\\n', ''), preserves legacy backups, and avoids NOT LIKE user_% filter", () => {
      const migrationPath = path.join(
        process.cwd(),
        'prisma/postgresql/migrations/20261228063000_phase3_better_auth_expand/migration.sql'
      )
      const sql = fs.readFileSync(migrationPath, 'utf8')
      const executableSql = sql.replace(/--.*$/gm, '')

      // Passkey public_key newline-stripping iron rule
      expect(executableSql).toContain(
        `replace(encode(a."credential_public_key", 'base64'), E'\\n', '')`
      )
      // Password migration iron rule: never filter with NOT LIKE 'user_%'
      expect(executableSql).not.toMatch(/NOT\s+LIKE\s+'user_%'/i)
      expect(executableSql).toContain(`'credential'`)
      // Expand-only safety: never drop legacy authenticators table or users.password column
      expect(executableSql).not.toMatch(/DROP\s+TABLE\s+["']?authenticators/i)
      expect(executableSql).not.toMatch(/DROP\s+COLUMN\s+["']?password/i)
    })

    it('strips PostgreSQL 76-char Base64 newlines so @better-auth/utils/base64 decodes COSE keys losslessly', () => {
      // Typical ES256 COSE public key is 77 bytes -> 104 Base64 chars -> PG wraps at col 76 with '\n'
      const rawCoseKey = crypto.randomBytes(77)
      const rawBase64 = rawCoseKey.toString('base64')
      const pgWrappedBase64 = rawBase64.replace(/(.{76})/g, '$1\n')
      expect(pgWrappedBase64).toContain('\n')

      // Confirm raw PG wrapped base64 fails @better-auth/utils/base64 decoding
      expect(() => base64.decode(pgWrappedBase64)).toThrow()

      // Confirm SQL `replace(..., E'\n', '')` equivalent decodes bit-for-bit identically
      const cleaned = pgWrappedBase64.replace(/\n/g, '')
      const decoded = base64.decode(cleaned)
      expect(Buffer.from(decoded)).toEqual(rawCoseKey)
    })
  })

  describe('Argon2 password hashing & verification compatibility', () => {
    it('hashes and verifies passwords with @node-rs/argon2', async () => {
      const hash = await hashPassword('CorrectHorseBatteryStaple!42')
      expect(hash).toMatch(/^\$argon2/)
      expect(await verifyPassword('CorrectHorseBatteryStaple!42', hash)).toBe(
        true
      )
      expect(await verifyPassword('wrong-password', hash)).toBe(false)
    })
  })

  describe('Better Auth configuration: suspended account blocking & anti-lockout', () => {
    it('does not accept an incoming admin role at registration', async () => {
      const { user, databaseHooks } = betterAuthInstance.options
      expect(user?.additionalFields?.role.input).toBe(false)
      const before = databaseHooks?.user?.create?.before
      const result = await before!({
        role: Role.Admin,
        isSuspend: true
      } as never)
      expect(result).toMatchObject({
        data: { role: Role.User, isSuspend: false }
      })
    })

    it('configures Pesto brand name, allowUnlinkingAll: false, and blocks suspended/deleted users in session.create.before hook', async () => {
      expect(betterAuthInstance.options.appName).toBe('Pesto')
      expect(betterAuthInstance.options.session?.cookieCache?.enabled).toBe(
        false
      )
      expect(
        betterAuthInstance.options.account?.accountLinking?.allowUnlinkingAll
      ).toBe(false)

      const beforeSessionCreate =
        betterAuthInstance.options.databaseHooks?.session?.create?.before
      expect(beforeSessionCreate).toBeTypeOf('function')

      mockPrisma.user.findUnique.mockResolvedValueOnce({
        isSuspend: true,
        deletedAt: null
      })
      await expect(
        beforeSessionCreate!({
          userId: 'user-suspended',
          token: 't',
          expiresAt: new Date()
        } as never)
      ).rejects.toThrow(APIError)

      mockPrisma.user.findUnique.mockResolvedValueOnce({
        isSuspend: false,
        deletedAt: new Date()
      })
      await expect(
        beforeSessionCreate!({
          userId: 'user-deleted',
          token: 't',
          expiresAt: new Date()
        } as never)
      ).rejects.toThrow(APIError)

      mockPrisma.user.findUnique.mockResolvedValueOnce({
        isSuspend: false,
        deletedAt: null
      })
      const allowed = await beforeSessionCreate!({
        userId: 'user-active',
        token: 't',
        expiresAt: new Date()
      } as never)
      expect(allowed).toBeTruthy()
    })

    it('blocks deleting the last passkey when user has no OAuth and no user-set password', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        extraFields: { passwordGenerated: true }
      })
      mockPrisma.passkey.count.mockResolvedValueOnce(1)
      mockPrisma.account.count
        .mockResolvedValueOnce(0) // OAuth
        .mockResolvedValueOnce(1) // auto-generated credential

      await expect(assertCanDeletePasskey('user-1')).rejects.toThrow(APIError)

      // Allowed when user has explicitly set a password
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        extraFields: { hasPassword: true }
      })
      mockPrisma.passkey.count.mockResolvedValueOnce(1)
      mockPrisma.account.count.mockResolvedValueOnce(0).mockResolvedValueOnce(1)

      await expect(assertCanDeletePasskey('user-1')).resolves.toBeUndefined()

      // Allowed when user has a linked OAuth provider
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        extraFields: { passwordGenerated: true }
      })
      mockPrisma.passkey.count.mockResolvedValueOnce(1)
      mockPrisma.account.count
        .mockResolvedValueOnce(1) // GitHub OAuth
        .mockResolvedValueOnce(0)

      await expect(assertCanDeletePasskey('user-1')).resolves.toBeUndefined()
    })
  })

  describe('Optional OAuth providers & BETTER_AUTH_SECRET resolution', () => {
    const baseAuthEnv = {
      NODE_ENV: 'test' as const,
      BETTER_AUTH_SECRET: 'better-auth-only-secret-0123456789abcdef',
      BETTER_AUTH_URL: 'http://localhost:3000',
      NEXTAUTH_SECRET: undefined as string | undefined,
      NEXTAUTH_URL: undefined as string | undefined,
      NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
      AUTH_GITHUB_ID: undefined as string | undefined,
      AUTH_GITHUB_SECRET: undefined as string | undefined,
      AUTH_GOOGLE_ID: undefined as string | undefined,
      AUTH_GOOGLE_SECRET: undefined as string | undefined
    }

    it('registers both GitHub and Google when both credential pairs are configured', () => {
      const bothEnv = {
        ...baseAuthEnv,
        AUTH_GITHUB_ID: 'gh-id',
        AUTH_GITHUB_SECRET: 'gh-secret',
        AUTH_GOOGLE_ID: 'gg-id',
        AUTH_GOOGLE_SECRET: 'gg-secret'
      }

      expect(getEnabledOAuthProviderMap(bothEnv)).toEqual({
        github: true,
        google: true
      })
      expect(getEnabledOAuthProviders(bothEnv)).toEqual(['github', 'google'])
      expect(buildSocialProvidersConfig(bothEnv)).toEqual({
        github: { clientId: 'gh-id', clientSecret: 'gh-secret' },
        google: { clientId: 'gg-id', clientSecret: 'gg-secret' }
      })

      const instance = createBetterAuth(bothEnv)
      expect(instance.options.socialProviders?.github).toEqual({
        clientId: 'gh-id',
        clientSecret: 'gh-secret'
      })
      expect(instance.options.socialProviders?.google).toEqual({
        clientId: 'gg-id',
        clientSecret: 'gg-secret'
      })
      expect(
        instance.options.account?.accountLinking?.trustedProviders
      ).toEqual(['github', 'google'])
    })

    it('enables GitHub-only and omits Google when Google credentials are absent or partial', () => {
      const githubOnlyEnv = {
        ...baseAuthEnv,
        AUTH_GITHUB_ID: 'gh-id',
        AUTH_GITHUB_SECRET: 'gh-secret',
        AUTH_GOOGLE_ID: 'gg-id-without-secret',
        AUTH_GOOGLE_SECRET: undefined
      }

      expect(getEnabledOAuthProviderMap(githubOnlyEnv)).toEqual({
        github: true,
        google: false
      })
      expect(getEnabledOAuthProviders(githubOnlyEnv)).toEqual(['github'])

      const instance = createBetterAuth(githubOnlyEnv)
      expect(instance.options.socialProviders?.github).toEqual({
        clientId: 'gh-id',
        clientSecret: 'gh-secret'
      })
      expect(instance.options.socialProviders).not.toHaveProperty('google')
      expect(
        instance.options.account?.accountLinking?.trustedProviders
      ).toEqual(['github'])
    })

    it('registers zero OAuth providers when neither GitHub nor Google is configured', () => {
      expect(getEnabledOAuthProviderMap(baseAuthEnv)).toEqual({
        github: false,
        google: false
      })
      expect(getEnabledOAuthProviders(baseAuthEnv)).toEqual([])
      expect(buildSocialProvidersConfig(baseAuthEnv)).toEqual({})

      const instance = createBetterAuth(baseAuthEnv)
      expect(instance.options.socialProviders).toEqual({})
      expect(instance.options.socialProviders).not.toHaveProperty('github')
      expect(instance.options.socialProviders).not.toHaveProperty('google')
      expect(
        instance.options.account?.accountLinking?.trustedProviders
      ).toEqual([])
    })

    it('accepts BETTER_AUTH_SECRET without NEXTAUTH_SECRET, falls back to NEXTAUTH_SECRET, and throws in production when neither is set', () => {
      expect(
        resolveAuthSecret({
          NODE_ENV: 'production',
          BETTER_AUTH_SECRET: 'ba-secret',
          NEXTAUTH_SECRET: undefined
        })
      ).toBe('ba-secret')

      expect(
        resolveAuthSecret({
          NODE_ENV: 'production',
          BETTER_AUTH_SECRET: undefined,
          NEXTAUTH_SECRET: 'legacy-nextauth-secret'
        })
      ).toBe('legacy-nextauth-secret')

      expect(() =>
        resolveAuthSecret(
          {
            NODE_ENV: 'production',
            BETTER_AUTH_SECRET: undefined,
            NEXTAUTH_SECRET: undefined
          },
          { strict: true }
        )
      ).toThrow(/BETTER_AUTH_SECRET/)

      expect(
        resolveAuthSecret(
          {
            NODE_ENV: 'production',
            BETTER_AUTH_SECRET: undefined,
            NEXTAUTH_SECRET: undefined
          },
          { strict: false }
        )
      ).toBeUndefined()
    })

    it('validates real env.mjs with BETTER_AUTH_SECRET only and all OAuth vars omitted', async () => {
      const originalEnv = { ...process.env }
      const originalWindow = (globalThis as { window?: unknown }).window
      try {
        vi.resetModules()
        vi.doUnmock('@/env.mjs')
        delete (globalThis as { window?: unknown }).window

        const mutableEnv = process.env as Record<string, string | undefined>
        mutableEnv.NODE_ENV = 'test'
        mutableEnv.SKIP_ENV_VALIDATION = ''
        mutableEnv.NEXT_PUBLIC_APP_URL = 'https://pesto.example.com'
        mutableEnv.BETTER_AUTH_SECRET = 'edgeone-better-auth-secret'
        delete mutableEnv.NEXTAUTH_SECRET
        delete mutableEnv.AUTH_GITHUB_ID
        delete mutableEnv.AUTH_GITHUB_SECRET
        delete mutableEnv.AUTH_GOOGLE_ID
        delete mutableEnv.AUTH_GOOGLE_SECRET

        const { env: parsedEnv } = await import('@/env.mjs')
        expect(parsedEnv.BETTER_AUTH_SECRET).toBe('edgeone-better-auth-secret')
        expect(parsedEnv.NEXTAUTH_SECRET).toBeUndefined()
        expect(parsedEnv.AUTH_GITHUB_ID).toBeUndefined()
        expect(parsedEnv.AUTH_GITHUB_SECRET).toBeUndefined()
        expect(parsedEnv.AUTH_GOOGLE_ID).toBeUndefined()
        expect(parsedEnv.AUTH_GOOGLE_SECRET).toBeUndefined()
      } finally {
        process.env = originalEnv
        if (originalWindow !== undefined) {
          ;(globalThis as { window?: unknown }).window = originalWindow
        }
        vi.resetModules()
      }
    })
  })

  describe('proxy.ts lightweight Better Auth cookie routing', () => {
    it('redirects unauthenticated requests on protected routes to /auth/signin with callbackUrl', async () => {
      for (const [route, expectedCallback, expectedCookie] of [
        ['/dashboard', '/dashboard', null],
        ['/zh-CN/dashboard/settings', '/dashboard/settings', 'zh-CN'],
        ['/admin', '/admin', null],
        ['/me', '/me', null]
      ] as const) {
        const req = new NextRequest(`http://localhost:3000${route}`)
        const res = await proxy(req)
        expect(res.status).toBe(307)
        const location = new URL(res.headers.get('location')!)
        expect(location.pathname).toBe('/auth/signin')
        expect(location.searchParams.get('callbackUrl')).toBe(expectedCallback)
        expect(res.cookies.get('NEXT_LOCALE')?.value ?? null).toBe(
          expectedCookie
        )
      }
    })

    it('defers signin redirects to live auth and allows /dashboard', async () => {
      const signedInAuthReq = new NextRequest(
        'http://localhost:3000/en/auth/signin?callbackUrl=https://evil.com/steal',
        {
          headers: {
            cookie: 'better-auth.session_token=valid-token-value'
          }
        }
      )
      const authRedirect = await proxy(signedInAuthReq)
      expect(authRedirect.status).toBe(307)
      expect(new URL(authRedirect.headers.get('location')!).pathname).toBe(
        '/auth/signin'
      )
      const signIn = await proxy(
        new NextRequest(
          'http://localhost:3000/auth/signin?callbackUrl=https://evil.com',
          { headers: signedInAuthReq.headers }
        )
      )
      expect(signIn.headers.get('location')).toBeNull()
      expect(signIn.headers.get('x-middleware-request-x-pesto-callback')).toBe(
        '/'
      )
      expect(authRedirect.cookies.get('NEXT_LOCALE')?.value).toBe('en')

      const signedInDashReq = new NextRequest(
        'http://localhost:3000/dashboard/settings',
        {
          headers: {
            cookie: 'better-auth.session_token=valid-token-value'
          }
        }
      )
      const dashRes = await proxy(signedInDashReq)
      expect(dashRes.headers.get('location')).toBeNull()

      const legacyDashReq = new NextRequest(
        'http://localhost:3000/en/dashboard/settings',
        {
          headers: {
            cookie: 'better-auth.session_token=valid-token-value'
          }
        }
      )
      const legacyDashRes = await proxy(legacyDashReq)
      expect(legacyDashRes.status).toBe(307)
      expect(new URL(legacyDashRes.headers.get('location')!).pathname).toBe(
        '/dashboard/settings'
      )
      expect(legacyDashRes.cookies.get('NEXT_LOCALE')?.value).toBe('en')
    })
  })

  describe('Password reset email dispatch & server-side Gravatar generation', () => {
    it('dispatches via Resend when configured and logs safely in non-production when omitted', async () => {
      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
      const devResult = await sendPasswordResetEmail({
        to: 'alice@example.com',
        url: 'http://localhost:3000/auth/password/reset?token=abc',
        token: 'abc'
      })
      expect(devResult).toEqual({ delivered: true, transport: 'console' })
      infoSpy.mockRestore()

      const originalFetch = globalThis.fetch
      try {
        mockEnv.RESEND_API_KEY = 're_test_123'
        mockEnv.EMAIL_FROM = 'noreply@pastebin.example.com'
        mockFetch.mockResolvedValueOnce({ ok: true, status: 200 })
        globalThis.fetch = mockFetch as unknown as typeof fetch

        const prodResult = await sendPasswordResetEmail({
          to: 'alice@example.com',
          url: 'https://pastebin.example.com/auth/password/reset?token=xyz',
          token: 'xyz'
        })
        expect(prodResult).toEqual({ delivered: true, transport: 'resend' })
        expect(mockFetch).toHaveBeenCalledWith(
          'https://api.resend.com/emails',
          expect.objectContaining({ method: 'POST' })
        )
        const [, fetchInit] = mockFetch.mock.calls[0] as [
          string,
          { body: string }
        ]
        const sentPayload = JSON.parse(fetchInit.body) as {
          subject: string
          html: string
        }
        expect(sentPayload.subject).toBe('Reset your Pesto password')
        expect(sentPayload.html).toContain('your Pesto account')
      } finally {
        globalThis.fetch = originalFetch
      }
    })

    it('builds Gravatar URLs on the server with node:crypto MD5 and prefers custom avatar', () => {
      expect(
        buildUserAvatarUrl('alice@example.com', 'https://cdn.example.com/a.png')
      ).toBe('https://cdn.example.com/a.png')

      const expectedHash = crypto
        .createHash('md5')
        .update('alice@example.com')
        .digest('hex')
      expect(buildUserAvatarUrl('  Alice@Example.com  ', null)).toBe(
        `https://cravatar.cn/avatar/${expectedHash}?d=mm&s=500`
      )
    })
  })

  describe('Legacy auth & query stack elimination verification', () => {
    it('removes legacy auth/query packages and files and uses pure RSC use()+useOptimistic() for passkeys', () => {
      const repoRoot = process.cwd()
      const pkg = JSON.parse(
        fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')
      ) as {
        dependencies: Record<string, string>
        devDependencies: Record<string, string>
      }
      const allDeps = { ...pkg.dependencies, ...pkg.devDependencies }

      for (const removedPkg of [
        'next-auth',
        '@auth/prisma-adapter',
        '@simplewebauthn/browser',
        '@simplewebauthn/server',
        '@simplewebauthn/types',
        'cookie-signature',
        '@types/cookie-signature',
        'ofetch',
        '@tanstack/react-query',
        'md5',
        '@types/md5',
        'jose'
      ]) {
        expect(allDeps).not.toHaveProperty(removedPkg)
      }

      for (const removedFile of [
        'utils/cookies.ts',
        'utils/user.ts',
        'libs/auth/webauthn.ts',
        'libs/auth/step-up.ts',
        'libs/auth/step-up-types.ts',
        'libs/auth/config/index.ts',
        'libs/auth/config/edge.ts',
        'libs/requests.ts',
        'components/provider.tsx',
        'hooks/requests/user.ts',
        'app/api/user/authenticators/route.ts',
        'app/api/auth/[...nextauth]/route.ts'
      ]) {
        expect(fs.existsSync(path.join(repoRoot, removedFile))).toBe(false)
      }

      const modalSrc = fs.readFileSync(
        path.join(
          repoRoot,
          'app/(app)/dashboard/settings/_components/modal.tsx'
        ),
        'utf8'
      )
      expect(modalSrc).toContain('use(passkeysPromise)')
      expect(modalSrc).toContain('useOptimistic(')

      const profilesSrc = fs.readFileSync(
        path.join(
          repoRoot,
          'app/(app)/dashboard/settings/_components/profiles.tsx'
        ),
        'utf8'
      )
      expect(profilesSrc).not.toContain('Change Email')
      expect(Role.User).toBe(1)
    })
  })
})
