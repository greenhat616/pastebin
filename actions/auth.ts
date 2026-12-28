'use server'

import { Role } from '@/enums/user'
import { env } from '@/env.mjs'
import { signIn } from '@/libs/auth'
import {
  NoAuthenticatorFoundError,
  getUserAuthenticationOptions,
  getUserRegisterOptions,
  verifyUserRegistration
} from '@/libs/auth/webauthn'
import client from '@/libs/prisma/client'
import {
  ActionError,
  publicActionClient,
  stepUpActionClient
} from '@/libs/safe-action'
import { createUser } from '@/libs/services/users/user'
import {
  AuthenticationResponseJSONSchema,
  RegistrationResponseJSONSchema,
  RequestSignUpWithWebAuthnSchema,
  SignInWithPasswordActionSchema,
  SignInWithWebAuthnSchema,
  SignUpWithPasswordActionSchema
} from '@/libs/validation/auth'
import { setCookie } from '@/utils/cookies'
import { sanitizeCallbackUrl } from '@/utils/url'
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON
} from '@simplewebauthn/types'
import { CredentialsSignin } from 'next-auth'
import { redirect } from 'next/navigation'
import { z } from 'zod'

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  )
}

/**
 * Password Sign-In (decoupled from WebAuthn)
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
      await signIn('credentials', {
        redirect: false,
        redirectTo: safeCallbackUrl,
        email: parsedInput.email,
        password: parsedInput.password
      })
    } catch (error) {
      if (error instanceof CredentialsSignin) {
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
 * WebAuthn Sign-In Step 1: Request challenge options (decoupled from password sign-in)
 */
export const requestSignInWithWebAuthnAction = publicActionClient
  .metadata({ actionName: 'requestSignInWithWebAuthn' })
  .inputSchema(SignInWithWebAuthnSchema)
  .action(
    async ({ parsedInput }): Promise<PublicKeyCredentialRequestOptionsJSON> => {
      const user = await client.user.findFirst({
        where: {
          email: parsedInput.email,
          deletedAt: null
        },
        select: {
          id: true,
          email: true,
          isSuspend: true
        }
      })

      if (!user || user.isSuspend) {
        throw new ActionError(
          'NO_AUTHENTICATOR_FOUND',
          'auth.signin.credentials.feedback.no_authenticator',
          { fallbackMessage: 'No passkey found, please sign in with password.' }
        )
      }

      try {
        const options = await getUserAuthenticationOptions({ id: user.id })
        await setCookie('next-auth.login_email', user.email, {
          sign: true,
          httpOnly: true,
          sameSite: 'strict',
          path: '/',
          maxAge: 60 * 5
        })
        return options
      } catch (error) {
        if (error instanceof NoAuthenticatorFoundError) {
          throw new ActionError(
            'NO_AUTHENTICATOR_FOUND',
            'auth.signin.credentials.feedback.no_authenticator',
            {
              fallbackMessage: 'No passkey found, please sign in with password.'
            }
          )
        }
        throw error
      }
    }
  )

const VerifySignInWithWebAuthnInputSchema = z.object({
  callbackUrl: z.string().optional(),
  ctx: AuthenticationResponseJSONSchema
})

/**
 * WebAuthn Sign-In Step 2: Verify assertion & establish session
 */
export const verifySignInWithWebAuthnAction = publicActionClient
  .metadata({ actionName: 'verifySignInWithWebAuthn' })
  .inputSchema(VerifySignInWithWebAuthnInputSchema)
  .action(async ({ parsedInput }) => {
    const safeCallbackUrl = sanitizeCallbackUrl(
      parsedInput.callbackUrl,
      env.NEXT_PUBLIC_APP_URL
    )

    try {
      await signIn('webauthnCredentials', {
        redirect: false,
        mode: 'authentication',
        response: JSON.stringify(parsedInput.ctx),
        redirectTo: safeCallbackUrl
      })
    } catch (error) {
      if (error instanceof CredentialsSignin) {
        throw new ActionError(
          'WEBAUTHN_INVALID',
          'auth.signin.webauthn.feedback.auth_invalid',
          { fallbackMessage: 'Passkey verification failed.' }
        )
      }
      throw error
    }

    redirect(safeCallbackUrl)
  })

/**
 * Password Sign-Up (decoupled from WebAuthn, handles concurrent P2002 email conflict)
 */
export const signUpWithPasswordAction = publicActionClient
  .metadata({ actionName: 'signUpWithPassword' })
  .inputSchema(SignUpWithPasswordActionSchema)
  .action(async ({ parsedInput }) => {
    const existing = await client.user.findFirst({
      where: { email: parsedInput.email },
      select: { id: true }
    })
    if (existing) {
      throw new ActionError(
        'EMAIL_ALREADY_TAKEN',
        'auth.signup.form.feedback.remote.email',
        { fallbackMessage: 'Email has already been taken.' }
      )
    }

    try {
      await createUser(parsedInput.email, parsedInput.password, {
        name: parsedInput.nickname,
        role: Role.User,
        extraFields: { hasPassword: true, passwordGenerated: false }
      })
    } catch (error) {
      if (isPrismaUniqueConstraintError(error)) {
        throw new ActionError(
          'EMAIL_ALREADY_TAKEN',
          'auth.signup.form.feedback.remote.email',
          { fallbackMessage: 'Email has already been taken.' }
        )
      }
      throw error
    }

    const safeCallbackUrl = sanitizeCallbackUrl(
      parsedInput.callbackUrl,
      env.NEXT_PUBLIC_APP_URL
    )

    try {
      await signIn('credentials', {
        redirect: false,
        email: parsedInput.email,
        password: parsedInput.password,
        redirectTo: safeCallbackUrl
      })
    } catch (error) {
      if (error instanceof CredentialsSignin) {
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
 * WebAuthn Sign-Up Step 1: Request registration options (decoupled from password sign-up)
 */
export const requestSignUpWithWebAuthnAction = publicActionClient
  .metadata({ actionName: 'requestSignUpWithWebAuthn' })
  .inputSchema(RequestSignUpWithWebAuthnSchema)
  .action(
    async ({
      parsedInput
    }): Promise<PublicKeyCredentialCreationOptionsJSON> => {
      const existing = await client.user.findFirst({
        where: { email: parsedInput.email },
        select: { id: true }
      })
      if (existing) {
        throw new ActionError(
          'EMAIL_ALREADY_TAKEN',
          'auth.signup.form.feedback.remote.email',
          { fallbackMessage: 'Email has already been taken.' }
        )
      }

      const options = await getUserRegisterOptions({
        email: parsedInput.email,
        name: parsedInput.nickname
      })

      await setCookie('next-auth.reg_email', parsedInput.email, {
        sign: true,
        httpOnly: true,
        sameSite: 'strict',
        path: '/',
        maxAge: 60 * 5
      })
      await setCookie('next-auth.reg_name', parsedInput.nickname, {
        sign: true,
        httpOnly: true,
        sameSite: 'strict',
        path: '/',
        maxAge: 60 * 5
      })

      return options
    }
  )

const VerifySignUpWithWebAuthnInputSchema = z.object({
  callbackUrl: z.string().optional(),
  ctx: RegistrationResponseJSONSchema
})

/**
 * WebAuthn Sign-Up Step 2: Verify registration & establish session
 */
export const verifySignUpWithWebAuthnAction = publicActionClient
  .metadata({ actionName: 'verifySignUpWithWebAuthn' })
  .inputSchema(VerifySignUpWithWebAuthnInputSchema)
  .action(async ({ parsedInput }) => {
    const safeCallbackUrl = sanitizeCallbackUrl(
      parsedInput.callbackUrl,
      env.NEXT_PUBLIC_APP_URL
    )

    try {
      await signIn('webauthnCredentials', {
        redirect: false,
        mode: 'registration',
        response: JSON.stringify(parsedInput.ctx),
        redirectTo: safeCallbackUrl
      })
    } catch (error) {
      if (isPrismaUniqueConstraintError(error)) {
        throw new ActionError(
          'EMAIL_ALREADY_TAKEN',
          'auth.signup.form.feedback.remote.email',
          { fallbackMessage: 'Email has already been taken.' }
        )
      }
      if (error instanceof CredentialsSignin) {
        throw new ActionError(
          'WEBAUTHN_INVALID',
          'auth.signin.webauthn.feedback.auth_invalid',
          { fallbackMessage: 'Passkey verification failed.' }
        )
      }
      throw error
    }

    redirect(safeCallbackUrl)
  })

/**
 * Add WebAuthn device while signed in (Step-up protected)
 */
export const requestAddWebAuthnAction = stepUpActionClient
  .metadata({
    actionName: 'requestAddWebAuthn',
    stepUpPurpose: 'manage_passkeys'
  })
  .action(async ({ ctx }): Promise<PublicKeyCredentialCreationOptionsJSON> => {
    return getUserRegisterOptions({
      id: ctx.user.id,
      email: ctx.user.email,
      name: ctx.user.name
    })
  })

const VerifyAddWebAuthnInputSchema = z.object({
  ctx: RegistrationResponseJSONSchema
})

/**
 * Verify & persist newly added WebAuthn device (Step-up protected)
 */
export const verifyAddWebAuthnAction = stepUpActionClient
  .metadata({
    actionName: 'verifyAddWebAuthn',
    stepUpPurpose: 'manage_passkeys'
  })
  .inputSchema(VerifyAddWebAuthnInputSchema)
  .outputSchema(
    z.object({
      verified: z.literal(true),
      credentialID: z.string()
    })
  )
  .action(async ({ parsedInput, ctx }) => {
    const result = await verifyUserRegistration(
      {
        id: ctx.user.id,
        email: ctx.user.email,
        name: ctx.user.name
      },
      parsedInput.ctx
    )
    if (!result.verified) {
      throw new ActionError(
        'WEBAUTHN_INVALID',
        'auth.signin.webauthn.feedback.auth_invalid',
        { fallbackMessage: 'Passkey verification failed.' }
      )
    }

    return {
      verified: true as const,
      credentialID: result.authenticator.credentialID
    }
  })
