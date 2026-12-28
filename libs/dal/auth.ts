import { Role } from '@/enums/user'
import { auth } from '@/libs/auth'
import client from '@/libs/prisma/client'
import type { Session } from 'next-auth'
import { cookies } from 'next/headers'
import crypto from 'node:crypto'
import { cache } from 'react'
import 'server-only'

export const ACTIVE_USER_SELECT = {
  id: true,
  email: true,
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
  name: string | null
  avatar: string | null
  website: string | null
  bio: string | null
  role: Role
  isSuspend: boolean
  deletedAt: Date | null
}

export type ActiveUserDTO = Omit<ActiveUserRecord, 'deletedAt'>

/**
 * Deduplicates `auth()` within a single React server request lifecycle.
 */
export const getCurrentSession = cache(async (): Promise<Session | null> => {
  return auth()
})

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
      website: user.website,
      bio: user.bio,
      role: user.role,
      isSuspend: user.isSuspend
    }
  }
)

const AUTH_SESSION_COOKIE_NAMES = [
  '__Secure-authjs.session-token',
  'authjs.session-token',
  '__Secure-next-auth.session-token',
  'next-auth.session-token'
] as const

/**
 * Derives a stable, opaque session identifier bound to the current Auth.js
 * session cookie for step-up JWE binding.
 */
export async function getCurrentSessionId(userId: string): Promise<string> {
  const cookieStore = await cookies()
  for (const name of AUTH_SESSION_COOKIE_NAMES) {
    const token = cookieStore.get(name)?.value
    if (token) {
      return crypto
        .createHash('sha256')
        .update(`${userId}:${token}`)
        .digest('base64url')
    }
  }
  return `session:${userId}`
}
