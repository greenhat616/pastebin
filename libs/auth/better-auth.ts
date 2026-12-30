import { Role } from '@/enums/user'
import { env } from '@/env.mjs'
import {
  sendPasswordResetEmail,
  sendVerification,
  reserveVerification,
  afterVerification,
  allowReset,
  neutralReset,
  resetDeadline,
  waitForReset,
  markPasswordSet
} from '@/libs/auth/email'
import {
  buildSocialProvidersConfig,
  getEnabledOAuthProviders
} from '@/libs/auth/oauth'
import client from '@/libs/prisma/client'
import { ipAddressHeaders } from '@/libs/request/client-ip'
import {
  hashPassword,
  hasUserSetPassword,
  verifyPassword
} from '@/libs/services/users/user'
import { passkey } from '@better-auth/passkey'
import { enforceAuthCaptcha } from '@/libs/captcha/auth'
import {
  beforeRegistration,
  bindRegistration,
  optionsPath,
  finishPath,
  parsePasskeySignupContext,
  checkRegistrationContext
} from '@/libs/captcha/passkey'
import { betterAuth, getCurrentAdapter } from 'better-auth'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import {
  APIError,
  createAuthMiddleware,
  getAuthoritativeSessionFromCtx
} from 'better-auth/api'
import { deleteSessionCookie } from 'better-auth/cookies'
import { nextCookies } from 'better-auth/next-js'
import crypto from 'node:crypto'
import 'server-only'

type BetterAuthEnv = Pick<
  typeof env,
  | 'NODE_ENV'
  | 'BETTER_AUTH_SECRET'
  | 'BETTER_AUTH_URL'
  | 'NEXTAUTH_SECRET'
  | 'NEXTAUTH_URL'
  | 'NEXT_PUBLIC_APP_URL'
  | 'AUTH_GITHUB_ID'
  | 'AUTH_GITHUB_SECRET'
  | 'AUTH_GOOGLE_ID'
  | 'AUTH_GOOGLE_SECRET'
>

export function resolveAuthSecret(
  authEnv: Pick<
    BetterAuthEnv,
    'BETTER_AUTH_SECRET' | 'NEXTAUTH_SECRET' | 'NODE_ENV'
  > = env,
  options?: { strict?: boolean }
): string | undefined {
  const secret = authEnv.BETTER_AUTH_SECRET ?? authEnv.NEXTAUTH_SECRET
  if (secret) return secret

  const isBuildPhase =
    process.env.NEXT_PHASE === 'phase-production-build' ||
    Boolean(process.env.SKIP_ENV_VALIDATION)
  const strict =
    options?.strict ?? (authEnv.NODE_ENV === 'production' && !isBuildPhase)

  if (strict) {
    throw new Error(
      'Missing auth secret: set BETTER_AUTH_SECRET (or legacy NEXTAUTH_SECRET).'
    )
  }

  return undefined
}

export async function assertCanDeletePasskey(userId: string) {
  const [userRecord, passkeyCount, oauthAccountCount, credentialAccountCount] =
    await Promise.all([
      client.user.findUnique({
        where: { id: userId },
        select: { extraFields: true }
      }),
      client.passkey.count({ where: { userId } }),
      client.account.count({
        where: { userId, NOT: { providerId: 'credential' } }
      }),
      client.account.count({
        where: { userId, providerId: 'credential', password: { not: null } }
      })
    ])

  const hasUsablePassword =
    credentialAccountCount > 0 && hasUserSetPassword(userRecord?.extraFields)
  const remainingAuthMethods =
    passkeyCount - 1 + oauthAccountCount + (hasUsablePassword ? 1 : 0)

  if (remainingAuthMethods < 1) {
    throw new APIError('BAD_REQUEST', {
      code: 'LAST_AUTH_METHOD',
      message: 'Cannot remove your last remaining sign-in method.'
    })
  }
}

export function createBetterAuth(authEnv: BetterAuthEnv = env) {
  const appURL = new URL(
    authEnv.BETTER_AUTH_URL ??
      authEnv.NEXTAUTH_URL ??
      authEnv.NEXT_PUBLIC_APP_URL
  )
  const socialProviders = buildSocialProvidersConfig(authEnv)
  const trustedProviders = getEnabledOAuthProviders(authEnv)

  return betterAuth({
    appName: 'Pesto',
    advanced: { ipAddress: { ipAddressHeaders } },
    secret: resolveAuthSecret(authEnv),
    baseURL: appURL.origin,
    trustedOrigins: [
      appURL.origin,
      new URL(authEnv.NEXT_PUBLIC_APP_URL).origin
    ],
    database: prismaAdapter(client, {
      provider: 'postgresql',
      transaction: true
    }),
    user: {
      fields: {
        image: 'avatar'
      },
      additionalFields: {
        deletedAt: {
          type: 'date',
          input: false,
          required: false,
          returned: false
        },
        extraFields: {
          type: 'json',
          input: false,
          required: false,
          returned: false
        },
        role: {
          type: 'number',
          defaultValue: Role.User,
          input: false
        },
        isSuspend: {
          type: 'boolean',
          defaultValue: false,
          input: false
        },
        website: {
          type: 'string',
          required: false
        },
        bio: {
          type: 'string',
          required: false
        }
      }
    },
    emailVerification: {
      sendOnSignUp: false,
      sendOnSignIn: false,
      autoSignInAfterVerification: false,
      expiresIn: 1800,
      async sendVerificationEmail(input, request) {
        if (!(await sendVerification(input, request))) {
          throw new APIError('SERVICE_UNAVAILABLE', {
            code: 'MAIL_UNAVAILABLE',
            message: 'Email unavailable.'
          })
        }
      },
      afterEmailVerification: afterVerification
    },
    emailAndPassword: {
      requireEmailVerification: false,
      enabled: true,
      autoSignIn: true,
      minPasswordLength: 1,
      maxPasswordLength: 256,
      password: {
        hash: async (password) => hashPassword(password),
        verify: async ({ hash, password }) => verifyPassword(password, hash)
      },
      sendResetPassword: sendPasswordResetEmail,
      resetPasswordTokenExpiresIn: 900,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: markPasswordSet
    },
    socialProviders,
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders,
        allowUnlinkingAll: false
      }
    },
    session: {
      freshAge: 60 * 15, // 15 minutes
      cookieCache: { enabled: false }
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: {
              ...user,
              // PostgreSQL alone decides whether this is the first account.
              role: Role.User,
              isSuspend: false
            }
          })
        }
      },
      session: {
        create: {
          before: async (session, ctx = null) => {
            // A newly registered user is visible only inside the adapter transaction.
            const user = ctx
              ? await (
                  await getCurrentAdapter(ctx.context.adapter)
                ).findOne<{ isSuspend: boolean; deletedAt: Date | null }>({
                  model: 'user',
                  where: [{ field: 'id', value: session.userId }],
                  select: ['isSuspend', 'deletedAt']
                })
              : await client.user.findUnique({
                  where: { id: session.userId },
                  select: { isSuspend: true, deletedAt: true }
                })
            if (!user || user.deletedAt) {
              throw new APIError('UNAUTHORIZED', {
                code: 'UNAUTHORIZED',
                message: 'Authentication required.'
              })
            }
            if (user.isSuspend) {
              throw new APIError('FORBIDDEN', {
                code: 'ACCOUNT_SUSPENDED',
                message: 'Your account has been suspended.'
              })
            }
            return { data: session }
          }
        }
      }
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Also cover the native Better Auth endpoints, including refreshes
        // where the session update hook receives only a partial patch.
        const token = await ctx.getSignedCookie(
          ctx.context.authCookies.sessionToken.name,
          ctx.context.secret
        )
        if (token && ctx.path !== '/sign-out') {
          const inactive = await client.session.findFirst({
            where: {
              token,
              user: { OR: [{ isSuspend: true }, { deletedAt: { not: null } }] }
            },
            select: { id: true }
          })
          if (inactive) {
            await client.session.deleteMany({ where: { id: inactive.id } })
            deleteSessionCookie(ctx)
            if (ctx.path === '/get-session') return ctx.json(null)
            throw new APIError('FORBIDDEN', {
              code: 'ACCOUNT_SUSPENDED',
              message: 'Inactive account.'
            })
          }
        }
        if (ctx.path === optionsPath || ctx.path === finishPath)
          return beforeRegistration(ctx)
        await enforceAuthCaptcha(ctx)
        if (ctx.path === '/request-password-reset') {
          const resetFinish = resetDeadline()
          if (!(await allowReset(ctx.body?.email))) {
            await waitForReset(resetFinish)
            return ctx.json(neutralReset)
          }
          return {
            context: {
              context: { resetFinish },
              body: {
                redirectTo: new URL(
                  '/auth/password/reset',
                  authEnv.NEXT_PUBLIC_APP_URL
                ).href
              }
            }
          }
        }
        if (
          ctx.path === '/passkey/delete-passkey' ||
          ctx.path === '/send-verification-email'
        ) {
          // before hooks run ahead of the endpoint's session middleware.
          const session = await getAuthoritativeSessionFromCtx<{
            role: number
          }>(ctx)
          if (!session)
            throw new APIError('UNAUTHORIZED', {
              code: 'UNAUTHORIZED',
              message: 'Sign in first.'
            })
          if (ctx.path === '/passkey/delete-passkey') {
            await assertCanDeletePasskey(session.user.id)
            return
          }
          const { user } = session
          if (
            user.emailVerified ||
            typeof ctx.body?.email !== 'string' ||
            ctx.body.email.toLowerCase() !== user.email.toLowerCase()
          ) {
            throw new APIError('FORBIDDEN', {
              code: 'VERIFICATION_NOT_ALLOWED',
              message: 'Verification not allowed.'
            })
          }
          const admission = await reserveVerification(user.id, user.role)
          if (admission === 'limited')
            throw new APIError('TOO_MANY_REQUESTS', {
              code: 'VERIFICATION_LIMITED',
              message: 'Try again later.'
            })
          if (admission === 'disabled')
            throw new APIError('FORBIDDEN', {
              code: 'MAIL_UNAVAILABLE',
              message: 'Email unavailable.'
            })
          return {
            context: {
              body: {
                email: user.email,
                callbackURL: new URL(
                  '/dashboard/settings',
                  authEnv.NEXT_PUBLIC_APP_URL
                ).href
              }
            }
          }
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path === optionsPath) return bindRegistration(ctx)
        if (ctx.path !== '/request-password-reset') return
        const { resetFinish } = ctx.context as typeof ctx.context & {
          resetFinish?: number
        }
        if (resetFinish) await waitForReset(resetFinish)
      })
    },
    plugins: [
      passkey({
        rpID: appURL.hostname,
        rpName: 'Pesto',
        origin: appURL.origin,
        registration: {
          requireSession: false,
          resolveUser: async ({ ctx, context }) => {
            const signup = parsePasskeySignupContext(context)
            if (!signup) {
              throw new APIError('BAD_REQUEST', {
                code: 'INVALID_SIGNUP_CONTEXT',
                message:
                  'Valid email and nickname are required for passkey sign-up.'
              })
            }
            await checkRegistrationContext(ctx, signup)
            const existing = await client.user.findUnique({
              where: { email: signup.email },
              select: { id: true }
            })
            if (existing) {
              throw new APIError('CONFLICT', {
                code: 'EMAIL_ALREADY_TAKEN',
                message: 'Email has already been taken.'
              })
            }
            return {
              id: crypto.randomUUID(),
              name: signup.email,
              displayName: signup.name
            }
          },
          afterVerification: async ({ ctx, context }) => {
            const session = await getAuthoritativeSessionFromCtx(ctx)
            if (session) return { userId: session.user.id }
            const signup = parsePasskeySignupContext(context)
            if (!signup) {
              throw new APIError('BAD_REQUEST', {
                code: 'INVALID_SIGNUP_CONTEXT',
                message: 'Invalid passkey sign-up context.'
              })
            }
            const existing = await ctx.context.internalAdapter.findUserByEmail(
              signup.email
            )
            if (existing) {
              throw new APIError('CONFLICT', {
                code: 'EMAIL_ALREADY_TAKEN',
                message: 'Email has already been taken.'
              })
            }
            // The plugin runs this callback, passkey persistence and sign-in
            // inside one adapter transaction when createSession is set.
            await checkRegistrationContext(ctx, signup)
            if (!ctx.body?.createSession)
              throw new APIError('BAD_REQUEST', {
                code: 'INVALID_SIGNUP_CONTEXT',
                message: 'Session required.'
              })
            const created = await ctx.context.internalAdapter.createUser(
              {
                email: signup.email,
                name: signup.name,
                emailVerified: false,
                extraFields: { passwordGenerated: true, hasPassword: false }
              },
              { method: 'passkey' }
            )
            return { userId: created.id }
          }
        }
      }),
      nextCookies()
    ]
  })
}

export const betterAuthInstance = createBetterAuth()

export type BetterAuthSession = typeof betterAuthInstance.$Infer.Session
