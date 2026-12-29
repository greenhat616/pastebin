'use server'

import type { Proof } from '@/libs/captcha/types'
import {
  proofHeaders,
  proofIdHeader,
  proofTokenHeader
} from '@/libs/captcha/proof'
import { env } from '@/env.mjs'
import type { Prisma } from '@/generated/prisma/client'
import { auth } from '@/libs/auth'
import client from '@/libs/prisma/client'
import { ActionError, publicActionClient } from '@/libs/safe-action'
import { parseUserExtraFields } from '@/libs/services/users/user'
import {
  ForgotPasswordSchema,
  PasswordResetSchema,
  SignInWithPasswordActionSchema,
  SignUpWithPasswordActionSchema
} from '@/libs/validation/auth'
import { sanitizeCallbackUrl } from '@/utils/url'
import { APIError } from 'better-auth/api'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'

async function authHeaders(proof?: Proof) {
  const result = new Headers(await headers())
  result.delete(proofIdHeader)
  result.delete(proofTokenHeader)
  for (const [name, value] of Object.entries(proofHeaders(proof)))
    result.set(name, value)
  return result
}
function throwCaptcha(error: unknown) {
  if (isBetterAuthErrorCode(error, ['CAPTCHA_REQUIRED']))
    throw new ActionError('VALIDATION_FAILED', 'errors.captcha_required')
}
function isBetterAuthErrorCode(error: unknown, codes: string[]): boolean {
  if (!(error instanceof APIError)) return false
  const body = error.body as { code?: string; message?: string } | undefined
  return Boolean(body?.code && codes.includes(body.code))
}

/**
 * Password Sign-In via Better Auth (`emailAndPassword` + `@node-rs/argon2`)
 */
export const signInWithPasswordAction = publicActionClient
  .metadata({ actionName: 'signInWithPassword' })
  .inputSchema(SignInWithPasswordActionSchema)
  .action(async ({ parsedInput }) => {
    const safeCallbackUrl = sanitizeCallbackUrl(
      parsedInput.callbackUrl,
      env.NEXT_PUBLIC_APP_URL
    )

    try {
      await auth.api.signInEmail({
        body: {
          email: parsedInput.email,
          password: parsedInput.password
        },
        headers: await authHeaders(parsedInput.captcha)
      })
    } catch (error) {
      throwCaptcha(error)
      if (isBetterAuthErrorCode(error, ['ACCOUNT_SUSPENDED'])) {
        throw new ActionError('ACCOUNT_SUSPENDED', 'errors.account_suspended', {
          fallbackMessage: 'Your account has been suspended.'
        })
      }
      if (error instanceof APIError) {
        throw new ActionError(
          'INVALID_CREDENTIALS',
          'auth.signin.credentials.feedback.invalid',
          { fallbackMessage: 'Invalid credentials.' }
        )
      }
      throw error
    }

    redirect(safeCallbackUrl)
  })

/**
 * Password Sign-Up via Better Auth (`emailAndPassword`, marks `extraFields.hasPassword = true`)
 */
export const signUpWithPasswordAction = publicActionClient
  .metadata({ actionName: 'signUpWithPassword' })
  .inputSchema(SignUpWithPasswordActionSchema)
  .action(async ({ parsedInput }) => {
    const safeCallbackUrl = sanitizeCallbackUrl(
      parsedInput.callbackUrl,
      env.NEXT_PUBLIC_APP_URL
    )

    let createdUserId: string | undefined
    try {
      const res = await auth.api.signUpEmail({
        body: {
          email: parsedInput.email,
          password: parsedInput.password,
          name: parsedInput.nickname
        },
        headers: await authHeaders(parsedInput.captcha)
      })
      createdUserId = res?.user?.id
    } catch (error) {
      throwCaptcha(error)
      if (
        isBetterAuthErrorCode(error, [
          'USER_ALREADY_EXISTS',
          'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL'
        ])
      ) {
        throw new ActionError(
          'EMAIL_ALREADY_TAKEN',
          'auth.signup.form.feedback.remote.email',
          { fallbackMessage: 'Email has already been taken.' }
        )
      }
      if (error instanceof APIError) {
        throw new ActionError('OPERATION_FAILED', 'errors.operation_failed', {
          fallbackMessage: error.message
        })
      }
      throw error
    }

    if (createdUserId) {
      const current = await client.user.findUnique({
        where: { id: createdUserId },
        select: { extraFields: true }
      })
      const nextExtraFields: Prisma.InputJsonObject = {
        ...(parseUserExtraFields(
          current?.extraFields
        ) as Prisma.InputJsonObject),
        hasPassword: true,
        passwordGenerated: false
      }
      await client.user.update({
        where: { id: createdUserId },
        data: { extraFields: nextExtraFields }
      })
    }

    redirect(safeCallbackUrl)
  })

/**
 * Request Password Reset Email (always returns neutral success to prevent email enumeration)
 */
export const requestPasswordResetAction = publicActionClient
  .metadata({ actionName: 'requestPasswordReset' })
  .inputSchema(ForgotPasswordSchema)
  .outputSchema(z.object({ requested: z.literal(true) }))
  .action(async ({ parsedInput }) => {
    const redirectTo = `${new URL(env.NEXT_PUBLIC_APP_URL).origin}/auth/password/reset`
    try {
      await auth.api.requestPasswordReset({
        body: {
          email: parsedInput.email,
          redirectTo
        },
        headers: await authHeaders(parsedInput.captcha)
      })
    } catch (error) {
      throwCaptcha(error)
      throw error
    }
    return { requested: true as const }
  })

/**
 * Complete Password Reset using one-time token from email
 */
export const resetPasswordAction = publicActionClient
  .metadata({ actionName: 'resetPassword' })
  .inputSchema(PasswordResetSchema)
  .outputSchema(z.object({ reset: z.literal(true) }))
  .action(async ({ parsedInput }) => {
    try {
      await auth.api.resetPassword({
        body: {
          token: parsedInput.token,
          newPassword: parsedInput.password
        },
        headers: await authHeaders(parsedInput.captcha)
      })
    } catch (error) {
      throwCaptcha(error)
      if (error instanceof APIError) {
        throw new ActionError(
          'VALIDATION_FAILED',
          'auth.reset_password.form.feedback.token.invalid',
          { fallbackMessage: 'Invalid or expired reset token.' }
        )
      }
      throw error
    }
    return { reset: true as const }
  })
