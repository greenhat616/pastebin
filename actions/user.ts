'use server'

import type { Prisma } from '@/generated/prisma/client'
import client from '@/libs/prisma/client'
import { authActionClient, stepUpActionClient } from '@/libs/safe-action'
import { hashPassword, parseUserExtraFields } from '@/libs/services/users/user'
import { ChangePasswordSchema, UserProfileSchema } from '@/libs/validation/user'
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

/**
 * Sets or updates the authenticated user's password after Better Auth fresh
 * session verification (`stepUpActionClient`), upserts the Better Auth
 * `credential` account with `@node-rs/argon2`, marks `extraFields.hasPassword`,
 * and revokes all other active sessions.
 */
export const modifyPasswordAction = stepUpActionClient
  .metadata({ actionName: 'modifyPassword' })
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

    await client.$transaction(async (tx) => {
      await tx.account.upsert({
        where: {
          providerId_accountId: {
            providerId: 'credential',
            accountId: ctx.user.id
          }
        },
        update: {
          password: hashedPassword
        },
        create: {
          userId: ctx.user.id,
          providerId: 'credential',
          accountId: ctx.user.id,
          password: hashedPassword
        }
      })

      await tx.user.update({
        where: { id: ctx.user.id },
        data: {
          extraFields: nextExtraFields
        }
      })

      await tx.session.deleteMany({
        where: {
          userId: ctx.user.id,
          id: { not: ctx.session.session.id }
        }
      })
    })

    return { updated: true as const }
  })
