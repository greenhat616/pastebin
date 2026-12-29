import { Role } from '@/enums/user'
import { getFieldError, resolveMessage } from '@/libs/validation/messages'
import { CreateNormalSnippetFormSchema } from '@/libs/validation/paste'
import { APIError } from 'better-auth/api'
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockGetServerSession,
  mockAuthApi,
  mockRedirect,
  mockRevalidatePath,
  mockPrisma,
  mockHashPassword,
  mockEnv
} = vi.hoisted(() => {
  const prismaObj = {
    user: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      create: vi.fn()
    },
    account: {
      upsert: vi.fn(),
      count: vi.fn()
    },
    passkey: {
      count: vi.fn()
    },
    session: {
      deleteMany: vi.fn()
    },
    paste: {
      create: vi.fn()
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
    mockAuthApi: {
      signInEmail: vi.fn(),
      signUpEmail: vi.fn(),
      requestPasswordReset: vi.fn(),
      resetPassword: vi.fn()
    },
    mockRedirect: vi.fn((url: string) => {
      const err = new Error(`NEXT_REDIRECT:${url}`) as Error & {
        digest?: string
      }
      err.digest = `NEXT_REDIRECT;replace;${url};307;`
      throw err
    }),
    mockRevalidatePath: vi.fn(),
    mockPrisma: prismaObj,
    mockHashPassword: vi.fn(async (pw: string) => `hashed:${pw}`),
    mockEnv: {
      NODE_ENV: 'test' as const,
      DB_ADAPTER: 'postgresql' as const,
      PG_POOL_MAX: 10,
      NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
      NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR:
        'https://cravatar.cn/avatar/{hash}?d=mm&s=500',
      NEXTAUTH_SECRET: 'phase2-safe-action-unit-test-secret-key',
      BETTER_AUTH_SECRET: 'phase2-safe-action-unit-test-secret-key',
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
  revalidatePath: mockRevalidatePath
}))
vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => {
    const messages: Record<string, string> = {
      'errors.unauthorized': 'Authentication required',
      'errors.account_suspended': 'Your account has been suspended',
      'errors.step_up_required': 'Additional verification is required',
      'errors.internal_error': 'Something went wrong',
      'auth.signup.form.feedback.remote.email': 'Email has already been taken',
      'auth.signin.credentials.feedback.invalid': 'Invalid credentials',
      'auth.reset_password.form.feedback.token.invalid': 'Invalid reset token'
    }
    const t = (key: string) => messages[key] ?? key
    t.has = (key: string) => key in messages
    return t
  })
}))
vi.mock('@/libs/auth', () => ({
  auth: { api: mockAuthApi },
  getServerSession: mockGetServerSession
}))
vi.mock('@/libs/prisma/client', () => ({
  appTable: (name: string) => name,
  default: mockPrisma
}))
vi.mock('@/libs/services/users/user', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/libs/services/users/user')>()
  return {
    ...actual,
    hashPassword: mockHashPassword
  }
})
vi.mock('@/libs/shiki', () => ({
  codeToHTML: vi.fn(async (code: string) => `<pre>${code}</pre>`)
}))

import {
  requestPasswordResetAction,
  resetPasswordAction,
  signInWithPasswordAction,
  signUpWithPasswordAction
} from '@/actions/auth'
import { submitPasteNormalAction } from '@/actions/paste'
import { modifyPasswordAction, modifyProfileAction } from '@/actions/user'
import { requireAdmin } from '@/libs/dal/admin/auth'
import { adminActionClient } from '@/libs/safe-action'
import { isSessionFresh, SESSION_FRESH_AGE_MS } from '@/libs/dal/auth'
import type { AuthSession } from '@/libs/auth'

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
  extraFields: {}
}

describe('Phase 2 & 3: Safe Actions, Better Auth Integration, Field Errors & T3 Env', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetServerSession.mockResolvedValue({
      session: { id: 'sess-1', createdAt: new Date() },
      user: { id: ACTIVE_USER.id, email: ACTIVE_USER.email }
    })
    mockPrisma.user.findUnique.mockResolvedValue(ACTIVE_USER)
  })

  describe('Safe Action middleware layers (auth, suspension, freshAge, sanitization)', () => {
    const adminOnly = adminActionClient
      .metadata({ actionName: 'testAdmin' })
      .action(async ({ ctx }) => ctx.user.id)

    it('trusts the current DB role and accepts only exactly Role.Admin', async () => {
      for (const role of [Role.User, 101, 0]) {
        mockPrisma.user.findUnique.mockResolvedValue({ ...ACTIVE_USER, role })
        expect((await adminOnly())?.serverError?.code).toBe('FORBIDDEN')
      }
      mockPrisma.user.findUnique.mockResolvedValue({
        ...ACTIVE_USER,
        role: Role.Admin
      })
      expect((await adminOnly())?.data).toBe(ACTIVE_USER.id)
      mockPrisma.user.findUnique.mockResolvedValue({
        ...ACTIVE_USER,
        role: Role.Admin,
        isSuspend: true
      })
      expect((await adminOnly())?.serverError?.code).toBe('ACCOUNT_SUSPENDED')
      mockPrisma.user.findUnique.mockResolvedValue({
        ...ACTIVE_USER,
        role: Role.Admin,
        deletedAt: new Date()
      })
      expect((await adminOnly())?.serverError?.code).toBe('UNAUTHORIZED')
    })

    it('allows ordinary admin reads but requires step-up for old sessions on writes', async () => {
      const now = Date.now()
      const session = (age: number) =>
        ({
          session: { id: 's', createdAt: new Date(now - age) },
          user: { id: ACTIVE_USER.id }
        }) as AuthSession
      expect(isSessionFresh(session(SESSION_FRESH_AGE_MS), now)).toBe(true)
      expect(isSessionFresh(session(SESSION_FRESH_AGE_MS + 1), now)).toBe(false)
      expect(isSessionFresh(session(-1), now)).toBe(false)
      mockGetServerSession.mockResolvedValue(
        session(SESSION_FRESH_AGE_MS + 1000)
      )
      mockPrisma.user.findUnique.mockResolvedValue({
        ...ACTIVE_USER,
        role: Role.Admin
      })
      expect((await requireAdmin()).user.id).toBe(ACTIVE_USER.id)
      expect((await adminOnly())?.serverError?.code).toBe('STEP_UP_REQUIRED')
    })

    it('does not run a write if the session disappeared after the initial check', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([])
      const result = await modifyProfileAction({ name: 'Bob' })
      expect(result?.serverError?.code).toBe('UNAUTHORIZED')
      expect(mockPrisma.user.update).not.toHaveBeenCalled()
    })

    it('blocks unauthenticated callers with localized UNAUTHORIZED error', async () => {
      mockGetServerSession.mockResolvedValue(null)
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

    it('enforces fresh session on modifyPasswordAction and upserts credential account', async () => {
      mockGetServerSession.mockResolvedValueOnce({
        session: {
          id: 'sess-old',
          createdAt: new Date(Date.now() - 16 * 60 * 1000)
        },
        user: { id: ACTIVE_USER.id, email: ACTIVE_USER.email }
      })
      const staleRes = await modifyPasswordAction({
        password: 'new-strong-password',
        password_confirmation: 'new-strong-password'
      })
      expect(staleRes?.serverError?.code).toBe('STEP_UP_REQUIRED')

      const freshRes = await modifyPasswordAction({
        password: 'new-strong-password',
        password_confirmation: 'new-strong-password'
      })
      expect(freshRes?.data).toEqual({ updated: true })
      expect(mockPrisma.account.upsert).toHaveBeenCalledTimes(1)
      expect(mockPrisma.session.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', id: { not: 'sess-1' } }
      })
    })
  })

  describe('Paste, Profile, Auth & Password Reset actions + field error mapping', () => {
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

    it('handles sign-up email conflict, sanitized sign-in redirects, and password reset actions via Better Auth API', async () => {
      mockAuthApi.signUpEmail.mockRejectedValueOnce(
        new APIError('UNPROCESSABLE_ENTITY', {
          code: 'USER_ALREADY_EXISTS',
          message: 'User already exists'
        })
      )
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

      mockAuthApi.signInEmail.mockResolvedValueOnce({ user: ACTIVE_USER })
      await expect(
        signInWithPasswordAction({
          email: 'alice@example.com',
          password: 'secret',
          callbackUrl: 'https://evil.example.com/phish'
        })
      ).rejects.toThrow('NEXT_REDIRECT:/')

      mockAuthApi.signInEmail.mockRejectedValueOnce(
        new APIError('UNAUTHORIZED', {
          code: 'INVALID_EMAIL_OR_PASSWORD',
          message: 'Invalid email or password'
        })
      )
      const badLogin = await signInWithPasswordAction({
        email: 'alice@example.com',
        password: 'wrong'
      })
      expect(badLogin?.serverError).toEqual({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid credentials'
      })

      mockAuthApi.requestPasswordReset.mockResolvedValueOnce({ status: true })
      const reqReset = await requestPasswordResetAction({
        email: 'alice@example.com'
      })
      expect(reqReset?.data).toEqual({ requested: true })

      mockAuthApi.resetPassword.mockResolvedValueOnce({ status: true })
      const doReset = await resetPasswordAction({
        token: 'reset-token-abc',
        password: 'new-password-123',
        password_confirmation: 'new-password-123'
      })
      expect(doReset?.data).toEqual({ reset: true })

      mockAuthApi.resetPassword.mockRejectedValueOnce(
        new APIError('BAD_REQUEST', {
          code: 'INVALID_TOKEN',
          message: 'Invalid token'
        })
      )
      const badReset = await resetPasswordAction({
        token: 'expired-token',
        password: 'new-password-123',
        password_confirmation: 'new-password-123'
      })
      expect(badReset?.serverError?.code).toBe('VALIDATION_FAILED')
    })
  })

  describe('T3 env boundary & legacy cleanup verification', () => {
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

      const scanDirs = ['actions', 'app', 'components', 'libs', 'utils']
      const forbiddenPatterns = [
        /\buseFormState\b/,
        /\bwrapTranslationKey\b/,
        /next\/dist\/client\/components\/redirect-error/,
        /Record<string,\s*any>/
      ]

      const walk = (dir: string): string[] => {
        if (!fs.existsSync(dir)) return []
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

vi.mock('@/libs/dal/settings', () => ({
  getSiteSettings: async () => ({
    mail: { value: { verification: 'optional' } },
    captcha: { version: 1, value: { actions: {} } }
  })
}))
