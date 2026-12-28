import { Role } from '@/enums/user'
import { env } from '@/env.mjs'
import { sendPasswordResetEmail } from '@/libs/auth/email'
import client from '@/libs/prisma/client'
import {
  hashPassword,
  hasUserSetPassword,
  verifyPassword
} from '@/libs/services/users/user'
import { passkey } from '@better-auth/passkey'
import { betterAuth } from 'better-auth'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { nextCookies } from 'better-auth/next-js'
import crypto from 'node:crypto'
import 'server-only'
import { z } from 'zod'

const appURL = new URL(
  env.BETTER_AUTH_URL ?? env.NEXTAUTH_URL ?? env.NEXT_PUBLIC_APP_URL
)

const PasskeySignupContextSchema = z.object({
  email: z.email(),
  name: z.string().trim().min(1).max(64)
})

function parsePasskeySignupContext(context: string | null | undefined) {
  if (!context) return null
  try {
    const parsed = PasskeySignupContextSchema.safeParse(JSON.parse(context))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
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

export const betterAuthInstance = betterAuth({
  appName: 'PasteBin',
  secret: env.BETTER_AUTH_SECRET ?? env.NEXTAUTH_SECRET,
  baseURL: appURL.origin,
  trustedOrigins: [appURL.origin, new URL(env.NEXT_PUBLIC_APP_URL).origin],
  database: prismaAdapter(client, {
    provider: 'postgresql'
  }),
  user: {
    fields: {
      image: 'avatar'
    },
    additionalFields: {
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
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
    minPasswordLength: 1,
    maxPasswordLength: 256,
    password: {
      hash: async (password) => hashPassword(password),
      verify: async ({ hash, password }) => verifyPassword(password, hash)
    },
    sendResetPassword: async ({ user, url, token }) => {
      await sendPasswordResetEmail({
        to: user.email,
        url,
        token
      })
    }
  },
  socialProviders: {
    github: {
      clientId: env.AUTH_GITHUB_ID,
      clientSecret: env.AUTH_GITHUB_SECRET
    },
    google: {
      clientId: env.AUTH_GOOGLE_ID,
      clientSecret: env.AUTH_GOOGLE_SECRET
    }
  },
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ['github', 'google'],
      allowUnlinkingAll: false
    }
  },
  session: {
    freshAge: 60 * 15, // 15 minutes
    cookieCache: {
      enabled: true,
      maxAge: 60 * 5 // 5 minutes signed cookie cache
    }
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => ({
          data: {
            ...user,
            role: typeof user.role === 'number' ? user.role : Role.User,
            isSuspend: false
          }
        })
      }
    },
    session: {
      create: {
        before: async (session) => {
          const user = await client.user.findUnique({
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
      if (ctx.path === '/passkey/delete-passkey') {
        const userId = ctx.context.session?.user?.id
        if (userId) {
          await assertCanDeletePasskey(userId)
        }
      }
    })
  },
  plugins: [
    passkey({
      rpID: appURL.hostname,
      rpName: 'PasteBin',
      origin: appURL.origin,
      registration: {
        requireSession: false,
        resolveUser: async ({ context }) => {
          const signup = parsePasskeySignupContext(context)
          if (!signup) {
            throw new APIError('BAD_REQUEST', {
              code: 'INVALID_SIGNUP_CONTEXT',
              message:
                'Valid email and nickname are required for passkey sign-up.'
            })
          }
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
          if (ctx.context.session?.user?.id) {
            return { userId: ctx.context.session.user.id }
          }
          const signup = parsePasskeySignupContext(context)
          if (!signup) {
            throw new APIError('BAD_REQUEST', {
              code: 'INVALID_SIGNUP_CONTEXT',
              message: 'Invalid passkey sign-up context.'
            })
          }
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
          const created = await client.user.create({
            data: {
              email: signup.email,
              name: signup.name,
              emailVerified: false,
              role: Role.User,
              isSuspend: false,
              extraFields: { passwordGenerated: true, hasPassword: false }
            },
            select: { id: true }
          })
          return { userId: created.id }
        }
      }
    }),
    nextCookies()
  ]
})

export type BetterAuthSession = typeof betterAuthInstance.$Infer.Session
