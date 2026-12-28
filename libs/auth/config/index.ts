import { Role } from '@/enums/user'
import { env } from '@/env.mjs'
import {
  verifyUserAuthentication,
  verifyUserRegistration
} from '@/libs/auth/webauthn'
import prisma from '@/libs/prisma/client'
import type { Prisma } from '@/generated/prisma/client'
import {
  createUser,
  findUserById,
  loginByEmail,
  parseUserExtraFields
} from '@/libs/services/users/user'
import {
  SignInWithPasswordSchema,
  VerifySignInWithWebAuthnSchema,
  VerifySignUpWithWebAuthnSchema
} from '@/libs/validation/auth'
import { deleteCookie, getCookie } from '@/utils/cookies'
import { PrismaAdapter } from '@auth/prisma-adapter'
import { merge, uniqueId } from 'lodash-es'
import CredentialsProvider from 'next-auth/providers/credentials'
import GitHub from 'next-auth/providers/github'
import Google from 'next-auth/providers/google'
import crypto from 'node:crypto'
// import 'server-only'
import { NextAuthConfig } from 'next-auth'
import { authConfig as edgeConfig } from './edge'

export async function authorizeWebAuthnCredentials(
  credentials: Partial<Record<string, unknown>>
) {
  const mode = credentials?.mode
  const rawResponse = credentials?.response
  if (
    (mode !== 'authentication' && mode !== 'registration') ||
    typeof rawResponse !== 'string' ||
    !rawResponse
  ) {
    return null
  }

  let parsedResponse: unknown
  try {
    parsedResponse = JSON.parse(rawResponse)
  } catch {
    return null
  }

  if (mode === 'authentication') {
    const emailCookie = await getCookie('next-auth.login_email', {
      signed: true
    })
    await deleteCookie('next-auth.login_email')

    const parsed = VerifySignInWithWebAuthnSchema.safeParse({
      email: emailCookie?.value,
      ctx: parsedResponse
    })
    if (!parsed.success) return null

    const user = await prisma.user.findFirst({
      where: {
        email: parsed.data.email,
        deletedAt: null
      }
    })
    if (!user || user.isSuspend) return null

    try {
      const verification = await verifyUserAuthentication(user, parsed.data.ctx)
      if (!verification.verified) return null
    } catch {
      return null
    }

    return user
  }

  const emailCookie = await getCookie('next-auth.reg_email', { signed: true })
  const nameCookie = await getCookie('next-auth.reg_name', { signed: true })
  await deleteCookie('next-auth.reg_email')
  await deleteCookie('next-auth.reg_name')

  const parsed = VerifySignUpWithWebAuthnSchema.safeParse({
    email: emailCookie?.value,
    name: nameCookie?.value,
    ctx: parsedResponse
  })
  if (!parsed.success) return null

  const existingUser = await prisma.user.findFirst({
    where: {
      email: parsed.data.email
    }
  })
  if (existingUser) return null

  try {
    const verification = await verifyUserRegistration(
      {
        email: parsed.data.email,
        name: parsed.data.name
      },
      parsed.data.ctx
    )
    if (!verification.verified) return null
    const user = await findUserById(verification.userID)
    if (!user || user.isSuspend || user.deletedAt) return null
    return user
  } catch {
    return null
  }
}

const adapter = PrismaAdapter(prisma)
export const authConfig = merge(edgeConfig, {
  providers: [
    GitHub({
      clientId: env.AUTH_GITHUB_ID,
      clientSecret: env.AUTH_GITHUB_SECRET
    }),
    Google({
      clientId: env.AUTH_GOOGLE_ID,
      clientSecret: env.AUTH_GOOGLE_SECRET
    }),
    CredentialsProvider({
      id: 'credentials',
      name: 'Credentials',
      credentials: {
        email: {
          label: 'Email',
          type: 'text',
          placeholder: 'example@domain.com'
        },
        password: { label: 'Password', type: 'password' }
      },
      async authorize(credentials) {
        const result =
          await SignInWithPasswordSchema.safeParseAsync(credentials)
        if (!result.success) return null
        const user = await loginByEmail(result.data.email, result.data.password)
        if (!user) return null
        return user
      }
    }),
    CredentialsProvider({
      id: 'webauthnCredentials',
      name: 'WebAuthn',
      credentials: {
        mode: { label: 'mode', type: 'text' },
        response: { label: 'response', type: 'text' }
      },
      authorize: authorizeWebAuthnCredentials
    })
  ],
  callbacks: {
    async jwt(state) {
      if (!state.trigger) return state.token
      const user = await prisma.user.findFirst({
        where: {
          id: state.user.id
        }
      })
      state.token.id = user!.id
      state.token.role = user!.role as Role
      state.token.avatar =
        user!.avatar ||
        env.NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR.replace(
          '{hash}',
          crypto.createHash('md5').update(user!.email).digest('hex')
        )
      state.token.isSuspended = user!.isSuspend
      return { ...state.token }
    }
  },
  adapter: {
    ...adapter,
    async createUser(profile) {
      const user = await prisma.user.findFirst({
        where: {
          email: profile.email
        }
      })
      if (user) {
        return {
          ...user,
          emailVerified: user.emailVerifiedAt
        }
      }
      const created = await createUser(profile.email, uniqueId('user_'), {
        avatar: profile.image,
        name: profile.name,
        emailVerified: Boolean(profile.emailVerified),
        emailVerifiedAt: profile.emailVerified,
        extraFields: { passwordGenerated: true }
      })
      return {
        ...created,
        emailVerified: created.emailVerifiedAt
      }
    }
  },
  events: {
    /**
     * Called when a user is created
     * @param message
     */
    async linkAccount(message) {
      if (!message.user.id) return
      const user = await findUserById(message.user.id)
      const extra = parseUserExtraFields(user?.extraFields)
      const nextExtraFields: Prisma.InputJsonObject = {
        ...(extra as Prisma.InputJsonObject),
        avatar: {
          ...(extra.avatar ?? {}),
          [message.account.provider]: message.profile.image ?? null
        }
      }
      await prisma.user.update({
        where: {
          id: user!.id
        },
        data: {
          extraFields: nextExtraFields
        }
      })
    },
    /**
     * Called when a user signs in
     * @param  {object} message
     */
    async signIn(message) {
      if (message.account?.type === 'credentials') return
      if (!message.profile || !message.user.id) return
      const user = await findUserById(message.user.id)
      const extra = parseUserExtraFields(user?.extraFields)
      const providerAvatar =
        message.profile.picture ||
        message.profile.avatar_url ||
        message.profile.image ||
        null
      const nextExtraFields: Prisma.InputJsonObject = {
        ...(extra as Prisma.InputJsonObject),
        avatar: {
          ...(extra.avatar ?? {}),
          [message.account!.provider]:
            typeof providerAvatar === 'string' ? providerAvatar : null
        }
      }
      await prisma.user.update({
        where: {
          id: message.user.id
        },
        data: {
          extraFields: nextExtraFields
        }
      })
    }
  },
  pages: {
    signIn: '/auth/signin',
    signOut: '/auth/signout',
    error: '/auth/error'
  }
} satisfies NextAuthConfig)
