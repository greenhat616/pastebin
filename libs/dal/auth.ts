import { Role } from '@/enums/user'
import { getServerSession, type AuthSession } from '@/libs/auth'
import { buildUserAvatarUrl } from '@/libs/auth/avatar'
import client from '@/libs/prisma/client'
import { cache } from 'react'
import 'server-only'

export const SESSION_FRESH_AGE_MS = 15 * 60 * 1000 // 15 minutes

export const ACTIVE_USER_SELECT = {
  id: true,
  email: true,
  emailVerified: true,
  createdAt: true,
  name: true,
  avatar: true,
  website: true,
  bio: true,
  role: true,
  isSuspend: true,
  deletedAt: true
} as const

export type ActiveUserRecord = {
  id: string
  email: string
  emailVerified: boolean
  createdAt: Date
  name: string | null
  avatar: string | null
  website: string | null
  bio: string | null
  role: Role
  isSuspend: boolean
  deletedAt: Date | null
}

export type ActiveUserDTO = Omit<
  ActiveUserRecord,
  'deletedAt' | 'createdAt' | 'emailVerified'
> & {
  avatarUrl: string
}

export type HeaderSessionDTO = {
  user: {
    id: string
    name: string | null
    email: string
    avatarUrl: string
    role: Role
  }
}

/**
 * Deduplicates Better Auth `getSession()` within a single React server request lifecycle.
 */
export const getCurrentSession = cache(
  async (): Promise<AuthSession | null> => {
    return getServerSession()
  }
)

/**
 * Fetches the current user's live DB status with an explicit non-sensitive
 * column whitelist (never selects `password`).
 */
export const getCurrentUserAuthRecord = cache(
  async (): Promise<ActiveUserRecord | null> => {
    const session = await getCurrentSession()
    if (!session?.user?.id) return null

    const user = await client.user.findUnique({
      where: { id: session.user.id },
      select: ACTIVE_USER_SELECT
    })
    if (!user) return null

    return {
      ...user,
      role: user.role as Role
    }
  }
)

/**
 * Returns the current active (non-deleted, non-suspended) user DTO, or `null`.
 */
export const getCurrentActiveUser = cache(
  async (): Promise<ActiveUserDTO | null> => {
    const user = await getCurrentUserAuthRecord()
    if (!user || user.deletedAt || user.isSuspend) return null
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatar,
      avatarUrl: buildUserAvatarUrl(user.email, user.avatar),
      website: user.website,
      bio: user.bio,
      role: user.role,
      isSuspend: user.isSuspend
    }
  }
)

/**
 * Returns a minimal client-safe session DTO for Header rendering (no raw token/secret fields).
 */
export const getHeaderSessionDTO = cache(
  async (): Promise<HeaderSessionDTO | null> => {
    const user = await getCurrentActiveUser()
    if (!user) return null
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
        role: user.role
      }
    }
  }
)

/**
 * Checks whether a Better Auth session was freshly created/re-authenticated
 * within `SESSION_FRESH_AGE_MS` (15 minutes).
 */
export function isSessionFresh(
  session: AuthSession | null | undefined,
  nowMs: number = Date.now()
): boolean {
  const createdAt = session?.session?.createdAt
  if (!createdAt) return false
  const issuedMs =
    createdAt instanceof Date
      ? createdAt.getTime()
      : Date.parse(String(createdAt))
  if (!Number.isFinite(issuedMs)) return false
  return issuedMs <= nowMs && nowMs - issuedMs <= SESSION_FRESH_AGE_MS
}
