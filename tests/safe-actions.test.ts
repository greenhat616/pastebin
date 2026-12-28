import { CredentialsAuthType } from '@/enums/app'
import { Role } from '@/enums/user'
import { getUserAuthenticatorsQueryKey } from '@/hooks/requests/user'
import { getFieldError, resolveMessage } from '@/libs/validation/messages'
import { CreateNormalSnippetFormSchema } from '@/libs/validation/paste'
import { CredentialsSignin } from 'next-auth'
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockAuth,
  mockSignIn,
  mockRedirect,
  mockRevalidatePath,
  mockCookiesJar,
  mockPrisma,
  mockHashPassword,
  mockVerifyPassword,
  mockCreateUser,
  mockEnv
} = vi.hoisted(() => {
  const cookieStore = new Map<string, string>()

  const prismaObj = {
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
      updateMany: vi.fn(),
      deleteMany: vi.fn()
    },
    account: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      delete: vi.fn()
    },
    paste: {
      create: vi.fn()
    },
    $transaction: vi.fn()
  }

  prismaObj.$transaction.mockImplementation(async (arg: unknown) =>
    typeof arg === 'function'
      ? (arg as (tx: typeof prismaObj) => Promise<unknown>)(prismaObj)
      : Promise.all(arg as Promise<unknown>[])
  )

  return {
    mockAuth: vi.fn(),
    mockSignIn: vi.fn(),
    mockRedirect: vi.fn((url: string) => {
      const err = new Error(`NEXT_REDIRECT:${url}`) as Error & {
        digest?: string
      }
      err.digest = `NEXT_REDIRECT;replace;${url};307;`
      throw err
    }),
    mockRevalidatePath: vi.fn(),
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
    mockPrisma: prismaObj,
    mockHashPassword: vi.fn(async (pw: string) => `hashed:${pw}`),
    mockVerifyPassword: vi.fn(),
    mockCreateUser: vi.fn(),
    mockEnv: {
      NODE_ENV: 'test' as const,
      DB_ADAPTER: 'postgresql' as const,
      PG_POOL_MAX: 10,
      NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
      NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR:
        'https://cravatar.cn/avatar/{hash}?d=mm&s=500',
      NEXTAUTH_SECRET: 'phase2-safe-action-unit-test-secret-key',
      AUTH_GITHUB_ID: 'gh-id',
      AUTH_GITHUB_SECRET: 'gh-secret',
      AUTH_GOOGLE_ID: 'google-id',
      AUTH_GOOGLE_SECRET: 'google-secret',
      CRON_TASK_TOKEN: undefined as string | undefined
    }
  }
})

vi.mock('server-only', () => ({}))
vi.mock('client-only', () => ({}))
vi.mock('@/env.mjs', () => ({ env: mockEnv }))
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => mockCookiesJar),
  headers: vi.fn(async () => new Headers())
}))
vi.mock('next/navigation', () => ({
  redirect: mockRedirect
}))
vi.mock('next/cache', () => ({
  revalidatePath: mockRevalidatePath
}))
vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => {
    const messages: Record<string, string> = {
      'errors.unauthorized': 'Authentication required',
      'errors.account_suspended': 'Your account has been suspended',
      'errors.step_up_required': 'Additional verification is required',
      'errors.internal_error': 'Something went wrong',
      'actions.user.remove_authenticator.last_auth_method':
        'Cannot remove your last remaining sign-in method',
      'actions.user.unlink_account.last_auth_method':
        'Cannot unlink your last remaining sign-in method',
      'auth.signup.form.feedback.remote.email': 'Email has already been taken',
      'auth.signin.credentials.feedback.invalid': 'Invalid credentials',
      'auth.signin.credentials.feedback.no_authenticator':
        'No passkey found, please sign in with password'
    }
    const t = (key: string) => messages[key] ?? key
    t.has = (key: string) => key in messages
    return t
  })
}))
vi.mock('@/libs/auth', () => ({
  auth: mockAuth,
  signIn: mockSignIn
}))
vi.mock('@/libs/prisma/client', () => ({
  default: mockPrisma
}))
vi.mock('@/libs/services/users/user', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/libs/services/users/user')>()
  return {
    ...actual,
    hashPassword: mockHashPassword,
    verifyPassword: mockVerifyPassword,
    createUser: mockCreateUser,
    findUserById: vi.fn(async (id: string) =>
      mockPrisma.user.findUnique({ where: { id } })
    )
  }
})
vi.mock('@/libs/shiki', () => ({
  codeToHTML: vi.fn(async (code: string) => `<pre>${code}</pre>`)
}))

import {
  requestSignInWithWebAuthnAction,
  signInWithPasswordAction,
  signUpWithPasswordAction
} from '@/actions/auth'
import { submitPasteNormalAction } from '@/actions/paste'
import {
  confirmTwiceAction,
  linkAccountAction,
  modifyPasswordAction,
  modifyProfileAction,
  removeAuthenticatorAction,
  requestTwiceConfirmationTokenAction,
  unlinkAccountAction
} from '@/actions/user'
import {
  STEP_UP_CHALLENGE_COOKIE,
  STEP_UP_CONFIRMED_COOKIE,
  consumeStepUpChallengeCookie,
  issueStepUpChallengeCookie,
  issueStepUpCookie,
  verifyStepUpCookie
} from '@/libs/auth/step-up'
import { getCurrentSessionId } from '@/libs/dal/auth'

const ACTIVE_USER = {
  id: 'user-1',
  email: 'alice@example.com',
  name: 'Alice',
  avatar: null,
  website: null,
  bio: null,
  role: Role.User,
  isSuspend: false,
  deletedAt: null,
  password: 'hashed:old-password',
  extraFields: {}
}

describe('Phase 2: Safe Actions, JWE Step-up, Anti-lockout, Field Errors & T3 Env', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCookiesJar.store.clear()
    mockAuth.mockResolvedValue({
      user: { id: ACTIVE_USER.id, email: ACTIVE_USER.email }
    })
    mockPrisma.user.findUnique.mockResolvedValue(ACTIVE_USER)
  })

  describe('Safe Action middleware layers (auth, suspension, sanitization)', () => {
    it('blocks unauthenticated callers with localized UNAUTHORIZED error', async () => {
      mockAuth.mockResolvedValue(null)
      const res = await modifyProfileAction({ name: 'Bob' })
      expect(res?.serverError).toEqual({
        code: 'UNAUTHORIZED',
        message: 'Authentication required'
      })
      expect(mockPrisma.user.update).not.toHaveBeenCalled()
    })

    it('blocks suspended users across authActionClient and public paste submissions', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...ACTIVE_USER,
        isSuspend: true
      })

      const profileRes = await modifyProfileAction({ name: 'Bob' })
      expect(profileRes?.serverError).toEqual({
        code: 'ACCOUNT_SUSPENDED',
        message: 'Your account has been suspended'
      })

      const pasteRes = await submitPasteNormalAction({
        poster: 'Alice',
        syntax: 'typescript',
        expiration: -1,
        content: 'const x = 1',
        redirect: false
      })
      expect(pasteRes?.serverError).toEqual({
        code: 'ACCOUNT_SUSPENDED',
        message: 'Your account has been suspended'
      })
      expect(mockPrisma.paste.create).not.toHaveBeenCalled()
    })

    it('sanitizes unexpected errors into INTERNAL_ERROR with traceId and no secret leakage', async () => {
      const consoleErrorSpy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {})
      mockPrisma.user.update.mockRejectedValueOnce(
        new Error('sensitive db password=supersecret')
      )

      const res = await modifyProfileAction({ name: 'Alice' })
      expect(res?.serverError?.code).toBe('INTERNAL_ERROR')
      expect(res?.serverError?.message).toBe('Something went wrong')
      expect(res?.serverError?.traceId).toMatch(/^[a-f0-9-]{8}$/)
      expect(JSON.stringify(res)).not.toContain('supersecret')
      consoleErrorSpy.mockRestore()
    })
  })

  describe('jose JWE Step-up binding (userId + sessionId + purpose + single-use challenge)', () => {
    it('enforces single-use challenge consumption and rejects mismatched session or purpose', async () => {
      const nonce = '550e8400-e29b-41d4-a716-446655440000'
      await issueStepUpChallengeCookie({
        userId: 'user-1',
        sessionId: 'sid-A',
        purpose: 'modify_password',
        nonce
      })

      expect(mockCookiesJar.store.get(STEP_UP_CHALLENGE_COOKIE)).toBeTruthy()

      const claims = await consumeStepUpChallengeCookie({
        expectedUserId: 'user-1',
        expectedSessionId: 'sid-A',
        expectedPurpose: 'modify_password',
        expectedNonce: nonce
      })
      expect(claims).toEqual({
        sub: 'user-1',
        sid: 'sid-A',
        purpose: 'modify_password',
        nonce
      })
      // Cookie was deleted upon consumption
      expect(mockCookiesJar.store.get(STEP_UP_CHALLENGE_COOKIE)).toBeUndefined()

      // Mismatched session fails
      await issueStepUpChallengeCookie({
        userId: 'user-1',
        sessionId: 'sid-A',
        purpose: 'modify_password',
        nonce
      })
      await expect(
        consumeStepUpChallengeCookie({
          expectedUserId: 'user-1',
          expectedSessionId: 'sid-B',
          expectedPurpose: 'modify_password',
          expectedNonce: nonce
        })
      ).rejects.toThrow('binding mismatch')
    })

    it('rejects JWE step-up token when sessionId or purpose does not match', async () => {
      mockCookiesJar.store.set('authjs.session-token', 'session-token-1')
      const sid1 = await getCurrentSessionId('user-1')

      await issueStepUpCookie({
        userId: 'user-1',
        sessionId: sid1,
        purpose: 'manage_passkeys',
        jti: '550e8400-e29b-41d4-a716-446655440001'
      })

      // Valid for matching purpose + session
      const verified = await verifyStepUpCookie({
        expectedUserId: 'user-1',
        expectedSessionId: sid1,
        expectedPurpose: 'manage_passkeys'
      })
      expect(verified.sub).toBe('user-1')

      // Rejected for a different purpose (modify_password)
      const wrongPurposeRes = await modifyPasswordAction({
        password: 'new-password',
        password_confirmation: 'new-password'
      })
      expect(wrongPurposeRes?.serverError?.code).toBe('STEP_UP_REQUIRED')

      // Rejected when Auth.js session cookie changes (different sid)
      mockCookiesJar.store.set('authjs.session-token', 'session-token-2')
      const wrongSessionRes = await removeAuthenticatorAction({
        credentialID: 'cred-1'
      })
      expect(wrongSessionRes?.serverError?.code).toBe('STEP_UP_REQUIRED')
    })

    it('completes password step-up flow and clears JWE cookie after modifyPasswordAction', async () => {
      const token = '550e8400-e29b-41d4-a716-446655440002'
      mockPrisma.authenticator.count.mockResolvedValue(0)
      mockVerifyPassword.mockResolvedValue(true)

      const reqRes = await requestTwiceConfirmationTokenAction({
        token,
        purpose: 'modify_password'
      })
      expect(reqRes?.data).toEqual({ mode: 'password' })

      const confirmRes = await confirmTwiceAction({
        authType: CredentialsAuthType.Password,
        token,
        purpose: 'modify_password',
        password: 'old-password'
      })
      expect(confirmRes?.data).toEqual({ confirmed: true })
      expect(mockCookiesJar.store.get(STEP_UP_CONFIRMED_COOKIE)).toBeTruthy()

      const modRes = await modifyPasswordAction({
        password: 'new-strong-password',
        password_confirmation: 'new-strong-password'
      })
      expect(modRes?.data).toEqual({ updated: true })
      expect(mockPrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'user-1' },
          data: expect.objectContaining({
            extraFields: expect.objectContaining({
              hasPassword: true,
              passwordGenerated: false
            })
          })
        })
      )
      expect(mockCookiesJar.store.get(STEP_UP_CONFIRMED_COOKIE)).toBeUndefined()
    })
  })

  describe('Anti-lockout & OAuth provider whitelist enforcement', () => {
    beforeEach(async () => {
      const sid = await getCurrentSessionId('user-1')
      await issueStepUpCookie({
        userId: 'user-1',
        sessionId: sid,
        purpose: 'general',
        jti: '550e8400-e29b-41d4-a716-446655440003'
      })
    })

    it('blocks removing the last authenticator when user has no OAuth and no real password', async () => {
      mockPrisma.authenticator.findFirst.mockResolvedValue({ id: BigInt(1) })
      mockPrisma.authenticator.count.mockResolvedValue(1)
      mockPrisma.account.count.mockResolvedValue(0)
      mockPrisma.user.findUnique.mockResolvedValue({
        ...ACTIVE_USER,
        extraFields: { passwordGenerated: true }
      })

      const res = await removeAuthenticatorAction({ credentialID: 'cred-only' })
      expect(res?.serverError).toEqual({
        code: 'LAST_AUTH_METHOD',
        message: 'Cannot remove your last remaining sign-in method'
      })
      expect(mockPrisma.authenticator.deleteMany).not.toHaveBeenCalled()
    })

    it('allows removing an authenticator when another sign-in method exists', async () => {
      mockPrisma.authenticator.findFirst.mockResolvedValue({ id: BigInt(1) })
      mockPrisma.authenticator.count.mockResolvedValue(1)
      mockPrisma.account.count.mockResolvedValue(0)
      mockPrisma.user.findUnique.mockResolvedValue({
        ...ACTIVE_USER,
        extraFields: { hasPassword: true }
      })
      mockPrisma.authenticator.deleteMany.mockResolvedValue({ count: 1 })

      const res = await removeAuthenticatorAction({ credentialID: 'cred-1' })
      expect(res?.data).toEqual({ credentialID: 'cred-1' })
      expect(mockPrisma.authenticator.deleteMany).toHaveBeenCalledWith({
        where: { credentialID: 'cred-1', userId: 'user-1' }
      })
    })

    it('blocks unlinking the last OAuth account when no passkey or real password exists', async () => {
      mockPrisma.account.findFirst.mockResolvedValue({
        provider: 'github',
        providerAccountId: 'gh-123'
      })
      mockPrisma.account.count.mockResolvedValue(1)
      mockPrisma.authenticator.count.mockResolvedValue(0)
      mockPrisma.user.findUnique.mockResolvedValue({
        ...ACTIVE_USER,
        extraFields: { passwordGenerated: true }
      })

      const res = await unlinkAccountAction({ providerID: 'github' })
      expect(res?.serverError).toEqual({
        code: 'LAST_AUTH_METHOD',
        message: 'Cannot unlink your last remaining sign-in method'
      })
      expect(mockPrisma.account.delete).not.toHaveBeenCalled()
    })

    it('rejects unsupported OAuth providers in linkAccountAction and unlinkAccountAction', async () => {
      const linkRes = await linkAccountAction({
        providerID: 'twitter' as 'github'
      })
      expect(linkRes?.validationErrors?.fieldErrors?.providerID).toBeTruthy()
      expect(mockSignIn).not.toHaveBeenCalled()

      const unlinkRes = await unlinkAccountAction({
        providerID: 'evil' as 'github'
      })
      expect(unlinkRes?.validationErrors?.fieldErrors?.providerID).toBeTruthy()
      expect(mockPrisma.account.delete).not.toHaveBeenCalled()
    })
  })

  describe('Paste, Profile, Auth actions & flattened field error mapping', () => {
    it('defaults CreateNormalSnippetFormSchema.redirect to true when omitted or null', () => {
      const omitted = CreateNormalSnippetFormSchema.parse({
        poster: 'Alice',
        syntax: 'text',
        expiration: -1,
        content: 'hello'
      })
      expect(omitted.redirect).toBe(true)

      const nullVal = CreateNormalSnippetFormSchema.parse({
        poster: 'Alice',
        syntax: 'text',
        expiration: -1,
        content: 'hello',
        redirect: null
      })
      expect(nullVal.redirect).toBe(true)

      const explicitFalse = CreateNormalSnippetFormSchema.parse({
        poster: 'Alice',
        syntax: 'text',
        expiration: -1,
        content: 'hello',
        redirect: '0'
      })
      expect(explicitFalse.redirect).toBe(false)
    })

    it('revalidates /dashboard/snippets on modal submit and redirects natively on homepage submit', async () => {
      mockPrisma.paste.create.mockResolvedValue({ id: 'paste-123' })

      const modalRes = await submitPasteNormalAction({
        poster: 'Alice',
        syntax: 'typescript',
        expiration: 1800,
        content: 'const a = 1',
        redirect: false
      })
      expect(modalRes?.data).toEqual({ id: 'paste-123' })
      expect(mockRevalidatePath).toHaveBeenCalledWith('/dashboard/snippets')

      await expect(
        submitPasteNormalAction({
          poster: 'Alice',
          syntax: 'typescript',
          expiration: 1800,
          content: 'const a = 1',
          redirect: true
        })
      ).rejects.toThrow('NEXT_REDIRECT:/v/paste-123')
    })

    it('maps unified name/website validation errors and resolves field messages cleanly', async () => {
      const res = await modifyProfileAction({
        name: '',
        website: 'not-a-valid-url'
      })
      expect(res?.validationErrors?.fieldErrors?.name?.[0]).toBe(
        'validation.user.name_too_short'
      )
      expect(res?.validationErrors?.fieldErrors?.website?.[0]).toBe(
        'validation.user.website_invalid'
      )

      const mockT = Object.assign(
        (k: string) =>
          k === 'validation.user.name_too_short' ? 'Nickname is required' : k,
        {
          has: (k: string) => k === 'validation.user.name_too_short'
        }
      )
      expect(
        getFieldError(
          undefined,
          res?.validationErrors?.fieldErrors?.name,
          mockT
        )
      ).toBe('Nickname is required')
      expect(resolveMessage('Plain message', mockT)).toBe('Plain message')
    })

    it('handles concurrent P2002 email conflict in signUpWithPasswordAction and sanitizes callbackUrl in signInWithPasswordAction', async () => {
      mockPrisma.user.findFirst.mockResolvedValue(null)
      mockCreateUser.mockRejectedValue({ code: 'P2002' })

      const signUpRes = await signUpWithPasswordAction({
        email: 'race@example.com',
        nickname: 'Race',
        password: 'password123',
        password_confirmation: 'password123'
      })
      expect(signUpRes?.serverError).toEqual({
        code: 'EMAIL_ALREADY_TAKEN',
        message: 'Email has already been taken'
      })

      mockSignIn.mockResolvedValue(undefined)
      await expect(
        signInWithPasswordAction({
          email: 'alice@example.com',
          password: 'secret',
          callbackUrl: 'https://evil.example.com/phish'
        })
      ).rejects.toThrow('NEXT_REDIRECT:/')

      mockSignIn.mockRejectedValue(new CredentialsSignin())
      const badLogin = await signInWithPasswordAction({
        email: 'alice@example.com',
        password: 'wrong'
      })
      expect(badLogin?.serverError).toEqual({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid credentials'
      })

      mockPrisma.user.findFirst.mockResolvedValue(null)
      const noPasskey = await requestSignInWithWebAuthnAction({
        email: 'nobody@example.com'
      })
      expect(noPasskey?.serverError?.code).toBe('NO_AUTHENTICATOR_FOUND')
    })
  })

  describe('T3 env boundary & TanStack Query isolation & legacy cleanup', () => {
    it('validates real T3 env.mjs schema defaults, coercion, emptyStringAsUndefined, and missing required vars', async () => {
      const originalEnv = { ...process.env }
      const originalWindow = (globalThis as { window?: unknown }).window
      try {
        vi.resetModules()
        vi.doUnmock('@/env.mjs')
        delete (globalThis as { window?: unknown }).window

        const mutableEnv = process.env as Record<string, string | undefined>
        mutableEnv.NODE_ENV = 'test'
        mutableEnv.SKIP_ENV_VALIDATION = ''
        mutableEnv.DB_ADAPTER = ''
        mutableEnv.PG_URL = ''
        mutableEnv.PG_POOL_MAX = '16'
        mutableEnv.NEXTAUTH_SECRET = 'real-secret'
        mutableEnv.AUTH_GITHUB_ID = 'gh-id'
        mutableEnv.AUTH_GITHUB_SECRET = 'gh-secret'
        mutableEnv.AUTH_GOOGLE_ID = 'gg-id'
        mutableEnv.AUTH_GOOGLE_SECRET = 'gg-secret'
        mutableEnv.NEXT_PUBLIC_APP_URL = 'http://localhost:3000'
        mutableEnv.NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR = ''

        const { env: parsedEnv } = await import('@/env.mjs')
        expect(parsedEnv.DB_ADAPTER).toBe('postgresql')
        expect(parsedEnv.PG_URL).toBeUndefined()
        expect(parsedEnv.PG_POOL_MAX).toBe(16)
        expect(parsedEnv.NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR).toBe(
          'https://cravatar.cn/avatar/{hash}?d=mm&s=500'
        )

        vi.resetModules()
        mutableEnv.DB_ADAPTER = 'invalid-adapter'
        await expect(import('@/env.mjs')).rejects.toThrow()
      } finally {
        process.env = originalEnv
        if (originalWindow !== undefined) {
          ;(globalThis as { window?: unknown }).window = originalWindow
        }
        vi.resetModules()
      }
    })

    it('isolates QueryClient per component instance and scopes query keys by userId', () => {
      const providerSrc = fs.readFileSync(
        path.join(process.cwd(), 'components/provider.tsx'),
        'utf8'
      )
      expect(providerSrc).toContain('useState(')
      expect(providerSrc).toContain('new QueryClient(')
      expect(getUserAuthenticatorsQueryKey('user-1')).toEqual([
        'user-authenticators',
        'user-1'
      ])
      expect(getUserAuthenticatorsQueryKey('user-2')).not.toEqual(
        getUserAuthenticatorsQueryKey('user-1')
      )
    })

    it('verifies legacy scaffolding files and patterns are completely eliminated', () => {
      const repoRoot = process.cwd()
      for (const deletedFile of [
        'hooks/actions.ts',
        'utils/actions.ts',
        'utils/strings.ts',
        'hooks/toast.ts'
      ]) {
        expect(fs.existsSync(path.join(repoRoot, deletedFile))).toBe(false)
      }

      const scanDirs = [
        'actions',
        'app',
        'components',
        'hooks',
        'libs',
        'utils'
      ]
      const forbiddenPatterns = [
        /\buseFormState\b/,
        /\bwrapTranslationKey\b/,
        /next\/dist\/client\/components\/redirect-error/,
        /Record<string,\s*any>/
      ]

      const walk = (dir: string): string[] => {
        const out: string[] = []
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name)
          if (entry.isDirectory()) out.push(...walk(full))
          else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full)
        }
        return out
      }

      for (const dir of scanDirs) {
        for (const file of walk(path.join(repoRoot, dir))) {
          const content = fs.readFileSync(file, 'utf8')
          for (const pattern of forbiddenPatterns) {
            expect(content, `${file} matched ${pattern}`).not.toMatch(pattern)
          }
        }
      }
    })
  })
})
