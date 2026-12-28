'use server'

import { CredentialsAuthType } from '@/enums/app'
import type { Prisma } from '@/generated/prisma/client'
import { signIn } from '@/libs/auth'
import {
  clearStepUpCookie,
  consumeStepUpChallengeCookie,
  issueStepUpChallengeCookie,
  issueStepUpCookie
} from '@/libs/auth/step-up'
import { StepUpPurposeSchema } from '@/libs/auth/step-up-types'
import {
  getUserAuthenticationOptions,
  verifyUserAuthentication
} from '@/libs/auth/webauthn'
import { getCurrentSessionId } from '@/libs/dal/auth'
import client from '@/libs/prisma/client'
import {
  ActionError,
  authActionClient,
  stepUpActionClient
} from '@/libs/safe-action'
import {
  findUserById,
  hashPassword,
  hasUserSetPassword,
  parseUserExtraFields,
  verifyPassword
} from '@/libs/services/users/user'
import { AuthenticationResponseJSONSchema } from '@/libs/validation/auth'
import {
  ChangePasswordSchema,
  SupportedOAuthProviderSchema,
  UserProfileSchema
} from '@/libs/validation/user'
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/types'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

const SafeProfileOutputSchema = z.object({
  name: z.string(),
  website: z.string().nullable(),
  bio: z.string().nullable()
})

export const modifyProfileAction = authActionClient
  .metadata({ actionName: 'modifyProfile' })
  .inputSchema(UserProfileSchema)
  .outputSchema(SafeProfileOutputSchema)
  .action(async ({ parsedInput, ctx }) => {
    const updated = await client.user.update({
      where: { id: ctx.user.id },
      data: {
        name: parsedInput.name,
        website: parsedInput.website ? parsedInput.website : null,
        bio: parsedInput.bio ? parsedInput.bio : null
      },
      select: {
        name: true,
        website: true,
        bio: true
      }
    })

    revalidatePath('/dashboard/settings')
    return {
      name: updated.name ?? parsedInput.name,
      website: updated.website,
      bio: updated.bio
    }
  })

const RequestTwiceConfirmationSchema = z.object({
  token: z.uuid({
    error: 'actions.user.request_twice_confirmation.invalid_token'
  }),
  purpose: StepUpPurposeSchema.default('general')
})

export const requestTwiceConfirmationTokenAction = authActionClient
  .metadata({ actionName: 'requestTwiceConfirmationToken' })
  .inputSchema(RequestTwiceConfirmationSchema)
  .action(
    async ({
      parsedInput,
      ctx
    }): Promise<
      | { mode: 'webauthn'; options: PublicKeyCredentialRequestOptionsJSON }
      | { mode: 'password' }
    > => {
      const sessionId = await getCurrentSessionId(ctx.user.id)
      await issueStepUpChallengeCookie({
        userId: ctx.user.id,
        sessionId,
        purpose: parsedInput.purpose,
        nonce: parsedInput.token
      })

      const authenticatorCount = await client.authenticator.count({
        where: { userId: ctx.user.id }
      })

      if (authenticatorCount > 0) {
        const options = await getUserAuthenticationOptions({ id: ctx.user.id })
        return { mode: 'webauthn', options }
      }

      return { mode: 'password' }
    }
  )

const ConfirmTwiceSchema = z.discriminatedUnion('authType', [
  z.object({
    authType: z.literal(CredentialsAuthType.Password),
    token: z.uuid(),
    purpose: StepUpPurposeSchema.default('general'),
    password: z
      .string()
      .min(1, { error: 'actions.user.confirm_twice.invalid_password' })
      .max(256)
  }),
  z.object({
    authType: z.literal(CredentialsAuthType.WebAuthn),
    token: z.uuid(),
    purpose: StepUpPurposeSchema.default('general'),
    ctx: AuthenticationResponseJSONSchema
  })
])

export const confirmTwiceAction = authActionClient
  .metadata({ actionName: 'confirmTwice' })
  .inputSchema(ConfirmTwiceSchema)
  .outputSchema(z.object({ confirmed: z.literal(true) }))
  .action(async ({ parsedInput, ctx }) => {
    const sessionId = await getCurrentSessionId(ctx.user.id)

    try {
      await consumeStepUpChallengeCookie({
        expectedUserId: ctx.user.id,
        expectedSessionId: sessionId,
        expectedPurpose: parsedInput.purpose,
        expectedNonce: parsedInput.token
      })
    } catch {
      throw new ActionError(
        'VALIDATION_FAILED',
        'actions.user.confirm_twice.invalid_ctx',
        { fallbackMessage: 'Invalid verification context.' }
      )
    }

    if (parsedInput.authType === CredentialsAuthType.Password) {
      const user = await findUserById(ctx.user.id)
      if (!user || !user.password) {
        throw new ActionError('UNAUTHORIZED', 'errors.unauthorized', {
          fallbackMessage: 'Authentication required.'
        })
      }
      const valid = await verifyPassword(parsedInput.password, user.password)
      if (!valid) {
        throw new ActionError(
          'INVALID_CREDENTIALS',
          'actions.user.confirm_twice.invalid_password',
          { fallbackMessage: 'Incorrect password.' }
        )
      }
    } else {
      const verification = await verifyUserAuthentication(
        { id: ctx.user.id },
        parsedInput.ctx
      )
      if (!verification.verified) {
        throw new ActionError(
          'WEBAUTHN_INVALID',
          'actions.user.confirm_twice.invalid_authentication_response',
          { fallbackMessage: 'Invalid passkey authentication response.' }
        )
      }
    }

    await issueStepUpCookie({
      userId: ctx.user.id,
      sessionId,
      purpose: parsedInput.purpose,
      jti: parsedInput.token
    })

    return { confirmed: true as const }
  })

export const modifyPasswordAction = stepUpActionClient
  .metadata({
    actionName: 'modifyPassword',
    stepUpPurpose: 'modify_password'
  })
  .inputSchema(ChangePasswordSchema)
  .outputSchema(z.object({ updated: z.literal(true) }))
  .action(async ({ parsedInput, ctx }) => {
    const currentUser = await client.user.findUnique({
      where: { id: ctx.user.id },
      select: { extraFields: true }
    })
    const nextExtraFields: Prisma.InputJsonObject = {
      ...(parseUserExtraFields(
        currentUser?.extraFields
      ) as Prisma.InputJsonObject),
      hasPassword: true,
      passwordGenerated: false
    }

    const hashedPassword = await hashPassword(parsedInput.password)
    await client.user.update({
      where: { id: ctx.user.id },
      data: {
        password: hashedPassword,
        extraFields: nextExtraFields
      }
    })

    await clearStepUpCookie()
    return { updated: true as const }
  })

const ModifyAuthenticatorNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: 'actions.user.modify_authenticator_name.invalid_input' })
    .max(256, {
      error: 'actions.user.modify_authenticator_name.invalid_input'
    }),
  credentialID: z.string().min(1)
})

export const modifyAuthenticatorName = stepUpActionClient
  .metadata({
    actionName: 'modifyAuthenticatorName',
    stepUpPurpose: 'manage_passkeys'
  })
  .inputSchema(ModifyAuthenticatorNameSchema)
  .outputSchema(
    z.object({
      credentialID: z.string(),
      name: z.string()
    })
  )
  .action(async ({ parsedInput, ctx }) => {
    const res = await client.authenticator.updateMany({
      where: {
        credentialID: parsedInput.credentialID,
        userId: ctx.user.id
      },
      data: { name: parsedInput.name }
    })

    if (res.count === 0) {
      throw new ActionError(
        'NOT_FOUND',
        'actions.user.modify_authenticator_name.no_authenticator_found',
        { fallbackMessage: 'Passkey not found.' }
      )
    }

    return {
      credentialID: parsedInput.credentialID,
      name: parsedInput.name
    }
  })

const RemoveAuthenticatorSchema = z.object({
  credentialID: z.string().min(1)
})

export const removeAuthenticatorAction = stepUpActionClient
  .metadata({
    actionName: 'removeAuthenticator',
    stepUpPurpose: 'manage_passkeys'
  })
  .inputSchema(RemoveAuthenticatorSchema)
  .outputSchema(z.object({ credentialID: z.string() }))
  .action(async ({ parsedInput, ctx }) => {
    await client.$transaction(async (tx) => {
      const target = await tx.authenticator.findFirst({
        where: {
          credentialID: parsedInput.credentialID,
          userId: ctx.user.id
        },
        select: { id: true }
      })
      if (!target) {
        throw new ActionError(
          'NOT_FOUND',
          'actions.user.remove_authenticator.no_authenticator_found',
          { fallbackMessage: 'Passkey not found.' }
        )
      }

      const [userRecord, authenticatorCount, accountCount] = await Promise.all([
        tx.user.findUnique({
          where: { id: ctx.user.id },
          select: { extraFields: true }
        }),
        tx.authenticator.count({ where: { userId: ctx.user.id } }),
        tx.account.count({ where: { userId: ctx.user.id } })
      ])

      const remainingAuthMethods =
        authenticatorCount -
        1 +
        accountCount +
        (hasUserSetPassword(userRecord?.extraFields) ? 1 : 0)

      if (remainingAuthMethods < 1) {
        throw new ActionError(
          'LAST_AUTH_METHOD',
          'actions.user.remove_authenticator.last_auth_method',
          {
            fallbackMessage: 'Cannot remove your last remaining sign-in method.'
          }
        )
      }

      await tx.authenticator.deleteMany({
        where: {
          credentialID: parsedInput.credentialID,
          userId: ctx.user.id
        }
      })
    })

    return { credentialID: parsedInput.credentialID }
  })

const LinkAccountSchema = z.object({
  providerID: SupportedOAuthProviderSchema
})

export const linkAccountAction = authActionClient
  .metadata({ actionName: 'linkAccount' })
  .inputSchema(LinkAccountSchema)
  .outputSchema(z.object({ url: z.string().min(1) }))
  .action(async ({ parsedInput, ctx }) => {
    const existing = await client.account.findFirst({
      where: {
        provider: parsedInput.providerID,
        userId: ctx.user.id
      },
      select: { providerAccountId: true }
    })

    if (existing) {
      throw new ActionError(
        'CONFLICT',
        'actions.user.link_account.account_already_linked',
        { fallbackMessage: 'This account is already linked.' }
      )
    }

    const url = await signIn(parsedInput.providerID, {
      redirect: false,
      redirectTo: '/dashboard/settings'
    })

    if (typeof url !== 'string' || !url) {
      throw new ActionError('OPERATION_FAILED', 'errors.operation_failed', {
        fallbackMessage: 'Failed to generate OAuth link URL.'
      })
    }

    return { url }
  })

const UnlinkAccountSchema = z.object({
  providerID: SupportedOAuthProviderSchema
})

export const unlinkAccountAction = stepUpActionClient
  .metadata({
    actionName: 'unlinkAccount',
    stepUpPurpose: 'unlink_account'
  })
  .inputSchema(UnlinkAccountSchema)
  .outputSchema(z.object({ providerID: SupportedOAuthProviderSchema }))
  .action(async ({ parsedInput, ctx }) => {
    await client.$transaction(async (tx) => {
      const record = await tx.account.findFirst({
        where: {
          provider: parsedInput.providerID,
          userId: ctx.user.id
        },
        select: {
          provider: true,
          providerAccountId: true
        }
      })

      if (!record) {
        throw new ActionError(
          'NOT_FOUND',
          'actions.user.unlink_account.account_not_linked',
          { fallbackMessage: 'This account is not linked.' }
        )
      }

      const [userRecord, accountCount, authenticatorCount] = await Promise.all([
        tx.user.findUnique({
          where: { id: ctx.user.id },
          select: { extraFields: true }
        }),
        tx.account.count({ where: { userId: ctx.user.id } }),
        tx.authenticator.count({ where: { userId: ctx.user.id } })
      ])

      const remainingAuthMethods =
        accountCount -
        1 +
        authenticatorCount +
        (hasUserSetPassword(userRecord?.extraFields) ? 1 : 0)

      if (remainingAuthMethods < 1) {
        throw new ActionError(
          'LAST_AUTH_METHOD',
          'actions.user.unlink_account.last_auth_method',
          {
            fallbackMessage: 'Cannot unlink your last remaining sign-in method.'
          }
        )
      }

      await tx.account.delete({
        where: {
          provider_providerAccountId: {
            provider: record.provider!,
            providerAccountId: record.providerAccountId!
          }
        }
      })
    })

    revalidatePath('/dashboard/settings')
    return { providerID: parsedInput.providerID }
  })
