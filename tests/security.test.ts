import { ResponseCode } from '@/enums/response'
import { Role } from '@/enums/user'
import { RuntimeMode } from '@/enums/app'
import { sanitizeCallbackUrl } from '@/utils/url'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockAuth,
  mockSignIn,
  mockRedirect,
  mockCookiesJar,
  mockPrisma,
  mockVerifyRegistrationResponse,
  mockVerifyAuthenticationResponse,
  mockDotenvConfig,
  mockEnv
} = vi.hoisted(() => {
  const cookieStore = new Map<string, string>()
  return {
    mockAuth: vi.fn(),
    mockSignIn: vi.fn(),
    mockRedirect: vi.fn((url: string) => {
      throw new Error(`NEXT_REDIRECT:${url}`)
    }),
    mockCookiesJar: {
      store: cookieStore,
      get: vi.fn((name: string) => {
        const value = cookieStore.get(name)
        return value !== undefined ? { name, value } : undefined
      }),
      set: vi.fn((name: string, value: string) => {
        cookieStore.set(name, value)
      }),
      delete: vi.fn((name: string) => {
        cookieStore.delete(name)
      })
    },
    mockPrisma: {
      user: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        create: vi.fn()
      },
      authenticator: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        deleteMany: vi.fn()
      },
      account: {
        findMany: vi.fn()
      },
      paste: {
        findMany: vi.fn(),
        deleteMany: vi.fn()
      },
      comment: {
        deleteMany: vi.fn()
      },
      $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops))
    },
    mockVerifyRegistrationResponse: vi.fn(),
    mockVerifyAuthenticationResponse: vi.fn(),
    mockDotenvConfig: vi.fn(),
    mockEnv: {
      DB_ADAPTER: 'postgresql',
      NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
      NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR:
        'https://cravatar.cn/avatar/{hash}?d=mm&s=500',
      NEXTAUTH_SECRET: 'test-secret-for-unit-tests',
      AUTH_GITHUB_ID: 'gh-id',
      AUTH_GITHUB_SECRET: 'gh-secret',
      AUTH_GOOGLE_ID: 'google-id',
      AUTH_GOOGLE_SECRET: 'google-secret',
      CRON_TASK_TOKEN: undefined as string | undefined
    }
  }
})

vi.mock('server-only', () => ({}))
vi.mock('@/env.mjs', () => ({ env: mockEnv }))
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => mockCookiesJar),
  headers: vi.fn(async () => new Headers())
}))
vi.mock('next/navigation', () => ({
  redirect: mockRedirect
}))
vi.mock('@/libs/auth', () => ({
  auth: mockAuth,
  signIn: mockSignIn
}))
vi.mock('@/libs/prisma/client', () => ({
  default: mockPrisma
}))
vi.mock('@auth/prisma-adapter', () => ({
  PrismaAdapter: vi.fn(() => ({}))
}))
vi.mock('@simplewebauthn/server', () => ({
  generateRegistrationOptions: vi.fn(async () => ({
    challenge: 'generated-reg-challenge'
  })),
  generateAuthenticationOptions: vi.fn(async () => ({
    challenge: 'generated-auth-challenge'
  })),
  verifyRegistrationResponse: mockVerifyRegistrationResponse,
  verifyAuthenticationResponse: mockVerifyAuthenticationResponse
}))
vi.mock('dotenv', () => ({
  config: mockDotenvConfig
}))
vi.mock('@/libs/auth/providers', () => ({
  providers: []
}))
vi.mock('@/app/[locale]/(app)/dashboard/settings/_components/profiles', () => ({
  default: vi.fn((props: unknown) => props)
}))

import {
  requestAddWebAuthnAction,
  verifyAddWebAuthnAction
} from '@/actions/auth'
import {
  modifyAuthenticatorName,
  modifyPasswordAction,
  modifyProfileAction,
  removeAuthenticatorAction
} from '@/actions/user'
import ProfileSection from '@/app/[locale]/(app)/dashboard/settings/_components/profile-section'
import { GET as runCronTask } from '@/app/api/task/route'
import { authorizeWebAuthnCredentials } from '@/libs/auth/config'
import { verifyUserAuthentication } from '@/libs/auth/webauthn'
import { loadEnv } from '@/utils/app'
import { setCookie } from '@/utils/cookies'

const sampleAuthResponse = {
  id: 'cred-1',
  rawId: 'cred-1',
  response: {
    clientDataJSON: 'Y2xpZW50',
    authenticatorData: 'YXV0aA',
    signature: 'c2ln'
  },
  clientExtensionResults: {},
  type: 'public-key' as const
}

const sampleRegResponse = {
  id: 'cred-1',
  rawId: 'cred-1',
  response: {
    clientDataJSON: 'Y2xpZW50',
    attestationObject: 'YXR0'
  },
  clientExtensionResults: {},
  type: 'public-key' as const
}

describe('P0 Security Regression Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCookiesJar.store.clear()
    mockEnv.CRON_TASK_TOKEN = undefined
  })

  describe('P0-1: webauthnCredentials takeover protection & single-use challenge', () => {
    it('rejects legacy { id, token } takeover payloads without cryptographic verification', async () => {
      const result = await authorizeWebAuthnCredentials({
        id: 'user-victim',
        token: 'leaked-credential-id'
      })
      expect(result).toBeNull()
      expect(mockPrisma.authenticator.findFirst).not.toHaveBeenCalled()
    })

    it('rejects authentication without a valid signed login_email cookie', async () => {
      const result = await authorizeWebAuthnCredentials({
        mode: 'authentication',
        response: JSON.stringify(sampleAuthResponse)
      })
      expect(result).toBeNull()
    })

    it('rejects authentication when WebAuthn cryptographic verification fails', async () => {
      await setCookie('next-auth.login_email', 'alice@example.com', {
        sign: true
      })
      await setCookie(
        'next-auth.challenge',
        JSON.stringify({
          challenge: 'challenge-fail-1',
          purpose: 'authenticate',
          subject: 'user:user-1'
        }),
        { sign: true }
      )
      mockPrisma.user.findFirst.mockResolvedValue({
        id: 'user-1',
        email: 'alice@example.com',
        isSuspend: false,
        deletedAt: null
      })
      mockPrisma.authenticator.findFirst.mockResolvedValue({
        id: BigInt(1),
        credentialID: 'cred-1',
        credentialPublicKey: Buffer.from([1, 2, 3]),
        counter: 1,
        transports: 'internal',
        fmt: 'none',
        userId: 'user-1'
      })
      mockVerifyAuthenticationResponse.mockResolvedValue({ verified: false })

      const result = await authorizeWebAuthnCredentials({
        mode: 'authentication',
        response: JSON.stringify(sampleAuthResponse)
      })
      expect(result).toBeNull()
      expect(mockCookiesJar.delete).toHaveBeenCalledWith(
        'next-auth.login_email'
      )
      expect(mockCookiesJar.delete).toHaveBeenCalledWith('next-auth.challenge')
    })

    it('rejects replaying the same signed WebAuthn challenge cookie', async () => {
      await setCookie(
        'next-auth.challenge',
        JSON.stringify({
          challenge: 'one-time-challenge-replay-test',
          purpose: 'authenticate',
          subject: 'user:user-1'
        }),
        { sign: true }
      )
      const capturedSignedCookie = mockCookiesJar.store.get(
        'next-auth.challenge'
      )!

      mockPrisma.authenticator.findFirst.mockResolvedValue({
        id: BigInt(1),
        credentialID: 'cred-1',
        credentialPublicKey: Buffer.from([1, 2, 3]),
        counter: 1,
        transports: 'internal',
        fmt: 'none',
        userId: 'user-1'
      })
      mockVerifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: {
          credentialID: 'cred-1',
          newCounter: 2,
          credentialDeviceType: 'singleDevice',
          credentialBackedUp: false
        }
      })

      const first = await verifyUserAuthentication(
        { id: 'user-1' },
        sampleAuthResponse
      )
      expect(first.verified).toBe(true)

      // Attacker replays captured raw Cookie header
      mockCookiesJar.store.set('next-auth.challenge', capturedSignedCookie)
      await expect(
        verifyUserAuthentication({ id: 'user-1' }, sampleAuthResponse)
      ).rejects.toThrow('Challenge already consumed')
    })
  })

  describe('P0-2: Step-up 2FA enforcement & WebAuthn registration verification', () => {
    beforeEach(() => {
      mockAuth.mockResolvedValue({
        user: { id: 'user-1', email: 'alice@example.com' }
      })
    })

    it('blocks all 5 sensitive actions when 2FA cookie is missing', async () => {
      const r1 = await requestAddWebAuthnAction()
      const r2 = await verifyAddWebAuthnAction({ ctx: sampleRegResponse })
      const r3 = await modifyPasswordAction({ password: 'new-strong-password' })
      const r4 = await modifyAuthenticatorName({
        name: 'My Key',
        credential_id: 'cred-1'
      })
      const r5 = await removeAuthenticatorAction({ credentialID: 'cred-1' })

      expect(r1.status).not.toBe(ResponseCode.OK)
      expect(r2.status).not.toBe(ResponseCode.OK)
      expect(r3.status).toBe(ResponseCode.NotAuthorized)
      expect(r4.status).toBe(ResponseCode.NotAuthorized)
      expect(r5.status).toBe(ResponseCode.NotAuthorized)

      expect(mockPrisma.user.update).not.toHaveBeenCalled()
      expect(mockPrisma.authenticator.updateMany).not.toHaveBeenCalled()
      expect(mockPrisma.authenticator.deleteMany).not.toHaveBeenCalled()
    })

    it('blocks cross-user 2FA cookie reuse', async () => {
      await setCookie(
        'user.twice_confirmed',
        `550e8400-e29b-41d4-a716-446655440000.${Date.now()}.other-user`,
        { sign: true }
      )
      const res = await modifyPasswordAction({
        password: 'new-strong-password'
      })
      expect(res.status).toBe(ResponseCode.NotAuthorized)
      expect(mockPrisma.user.update).not.toHaveBeenCalled()
    })

    it('returns OperationFailed in verifyAddWebAuthnAction when registration verification is false', async () => {
      await setCookie(
        'user.twice_confirmed',
        `550e8400-e29b-41d4-a716-446655440000.${Date.now()}.user-1`,
        { sign: true }
      )
      await setCookie(
        'next-auth.challenge',
        JSON.stringify({
          challenge: 'reg-challenge-unverified',
          purpose: 'register',
          subject: 'user:user-1'
        }),
        { sign: true }
      )
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice'
      })
      mockVerifyRegistrationResponse.mockResolvedValue({ verified: false })

      const res = await verifyAddWebAuthnAction({ ctx: sampleRegResponse })
      expect(res.status).toBe(ResponseCode.OperationFailed)
      expect(mockPrisma.authenticator.create).not.toHaveBeenCalled()
    })
  })

  describe('P0-3a: Password hash leak prevention', () => {
    it('modifyProfileAction uses explicit select whitelist without password', async () => {
      mockAuth.mockResolvedValue({
        user: { id: 'user-1', email: 'alice@example.com' }
      })
      mockPrisma.user.update.mockResolvedValue({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
        avatar: null,
        website: 'https://example.com',
        bio: 'Hello'
      })

      const formData = new FormData()
      formData.set('nickname', 'Alice')
      formData.set('website', 'https://example.com')
      formData.set('bio', 'Hello')

      const res = await modifyProfileAction({}, formData)
      expect(res.status).toBe(ResponseCode.OK)
      const updateArg = mockPrisma.user.update.mock.calls[0][0]
      expect(updateArg.select).toEqual({
        id: true,
        email: true,
        name: true,
        avatar: true,
        website: true,
        bio: true
      })
      expect(updateArg.select).not.toHaveProperty('password')
      expect(JSON.stringify(res)).not.toContain('$argon2')
      expect(JSON.stringify(res)).not.toContain('password')
    })

    it('ProfileSection queries user with explicit select whitelist excluding password', async () => {
      mockAuth.mockResolvedValue({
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

      await ProfileSection()
      const queryArg = mockPrisma.user.findUnique.mock.calls[0][0]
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

  describe('P0-3b: Open redirect callbackUrl sanitization', () => {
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

  describe('P0-3c & P0-4: /api/task mandatory auth, Comment FK cleanup, and error handling', () => {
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

    it('deletes comments before expired pastes in a transaction when authorized', async () => {
      mockEnv.CRON_TASK_TOKEN = 'super-secret-cron-token'
      mockPrisma.user.findFirst.mockResolvedValue({
        id: 'u1',
        role: Role.Admin
      })
      mockPrisma.paste.findMany.mockResolvedValue([
        { id: 'paste-1' },
        { id: 'paste-2' }
      ])
      mockPrisma.comment.deleteMany.mockResolvedValue({ count: 3 })
      mockPrisma.paste.deleteMany.mockResolvedValue({ count: 2 })

      const req = new NextRequest('http://localhost:3000/api/task', {
        headers: { Authorization: 'Bearer super-secret-cron-token' }
      })
      const res = await runCronTask(req)
      expect(res.status).toBe(200)
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1)
      expect(mockPrisma.comment.deleteMany).toHaveBeenCalledWith({
        where: { pasteId: { in: ['paste-1', 'paste-2'] } }
      })
      expect(mockPrisma.paste.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['paste-1', 'paste-2'] } }
      })
    })

    it('returns 500 instead of swallowing errors on database failure', async () => {
      mockEnv.CRON_TASK_TOKEN = 'super-secret-cron-token'
      mockPrisma.user.findFirst.mockRejectedValue(
        new Error('DB connection lost')
      )

      const req = new NextRequest('http://localhost:3000/api/task', {
        headers: { Authorization: 'Bearer super-secret-cron-token' }
      })
      const res = await runCronTask(req)
      expect(res.status).toBe(500)
    })
  })

  describe('utils/app.ts loadEnv switch break fix', () => {
    it('loads only development env files without falling through to production/test', () => {
      loadEnv(RuntimeMode.Development)
      const loadedPaths = mockDotenvConfig.mock.calls.map((call) =>
        String(call[0]?.path || '')
      )
      expect(
        loadedPaths.some((p) => p.endsWith('.env.development.local'))
      ).toBe(true)
      expect(loadedPaths.some((p) => p.endsWith('.env.development'))).toBe(true)
      expect(loadedPaths.some((p) => p.endsWith('.env.production.local'))).toBe(
        false
      )
      expect(loadedPaths.some((p) => p.endsWith('.env.production'))).toBe(false)
      expect(loadedPaths.some((p) => p.endsWith('.env.test.local'))).toBe(false)
    })
  })
})
