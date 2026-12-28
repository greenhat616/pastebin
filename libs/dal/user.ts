import { getCurrentSession } from '@/libs/dal/auth'
import client from '@/libs/prisma/client'
import { cache } from 'react'
import 'server-only'

export const SAFE_USER_PROFILE_SELECT = {
  id: true,
  email: true,
  name: true,
  avatar: true,
  website: true,
  bio: true
} as const

export type SafeUserProfileDTO = {
  id: string
  email: string
  name: string | null
  avatar: string | null
  website: string | null
  bio: string | null
}

/**
 * Returns a safe, explicitly whitelisted user profile DTO (never selects `password`).
 */
export const getSafeUserProfileDTO = cache(
  async (userId?: string): Promise<SafeUserProfileDTO | null> => {
    const resolvedUserId = userId ?? (await getCurrentSession())?.user?.id
    if (!resolvedUserId) return null

    return client.user.findUnique({
      where: {
        id: resolvedUserId
      },
      select: SAFE_USER_PROFILE_SELECT
    })
  }
)

/**
 * Returns only the linked OAuth provider IDs for a user (never selects OAuth tokens).
 */
export const getUserLinkedAccountProviders = cache(
  async (userId: string): Promise<string[]> => {
    const accounts = await client.account.findMany({
      where: { userId },
      select: { providerId: true, provider: true }
    })
    return accounts
      .map((account) => account.providerId ?? account.provider)
      .filter((p): p is string => Boolean(p))
  }
)
