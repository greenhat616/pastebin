import { weatherConfig } from '@/libs/weather/config'
import { weatherAccount, type WeatherAccount } from '@/libs/weather/preferences'
import { buildUserAvatarUrl } from '@/libs/auth/avatar'
import { getCurrentActiveUser } from '@/libs/dal/auth'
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
  weather?: WeatherAccount
  id: string
  email: string
  name: string | null
  avatar: string | null
  avatarUrl: string
  website: string | null
  bio: string | null
}

export type SafePasskeyDTO = {
  id: string
  name: string | null
  credentialID: string
  deviceType: string
  backedUp: boolean
  createdAt: string
}

/**
 * Returns a safe, explicitly whitelisted user profile DTO (never selects `password`),
 * with a server-computed `avatarUrl` via `node:crypto`.
 */
export const getSafeUserProfileDTO = cache(
  async (userId?: string): Promise<SafeUserProfileDTO | null> => {
    const resolvedUserId = (await getCurrentActiveUser())?.id
    if (!resolvedUserId || (userId !== undefined && userId !== resolvedUserId))
      return null

    const enabled = !!weatherConfig()
    const user = await client.user.findUnique({
      where: {
        id: resolvedUserId
      },
      select: {
        ...SAFE_USER_PROFILE_SELECT,
        ...(enabled ? { extraFields: true } : {})
      }
    })
    if (!user) return null

    const { extraFields, ...profile } = user
    return {
      ...profile,
      ...(enabled ? { weather: weatherAccount(user.id, extraFields) } : {}),
      avatarUrl: buildUserAvatarUrl(user.email, user.avatar)
    }
  }
)

export type LinkedOAuthAccountDTO = {
  id: string
  providerId: string
}

/**
 * Returns only the linked OAuth account IDs & provider IDs for a user
 * (excluding `credential`, never selecting OAuth tokens).
 */
export const getUserLinkedAccounts = cache(
  async (userId: string): Promise<LinkedOAuthAccountDTO[]> => {
    if ((await getCurrentActiveUser())?.id !== userId) return []
    return client.account.findMany({
      where: {
        userId,
        NOT: {
          providerId: 'credential'
        }
      },
      select: {
        id: true,
        providerId: true
      }
    })
  }
)

export const getUserLinkedAccountProviders = cache(
  async (userId: string): Promise<string[]> => {
    const accounts = await getUserLinkedAccounts(userId)
    return accounts.map((account) => account.providerId)
  }
)

/**
 * Returns a client-safe list of Passkeys for the authenticated user.
 * Designed to be passed un-awaited from RSC to client modals and unwrapped
 * with React 19 `use()` + `<Suspense>`.
 */
export const getUserPasskeys = cache(
  async (userId: string): Promise<SafePasskeyDTO[]> => {
    if ((await getCurrentActiveUser())?.id !== userId) return []
    const passkeys = await client.passkey.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        credentialID: true,
        deviceType: true,
        backedUp: true,
        createdAt: true
      }
    })
    return passkeys.map((pk) => ({
      id: pk.id,
      name: pk.name,
      credentialID: pk.credentialID,
      deviceType: pk.deviceType,
      backedUp: pk.backedUp,
      createdAt: pk.createdAt.toISOString()
    }))
  }
)
