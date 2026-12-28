import { buildUserAvatarUrl } from '@/libs/auth/avatar'
import client from '@/libs/prisma/client'
import { visiblePasteWhere } from '@/libs/prisma/visibility'
import { cache } from 'react'
import 'server-only'

export const SAFE_PASTE_AUTHOR_SELECT = {
  id: true,
  email: true,
  name: true,
  avatar: true
} as const

/**
 * Fetches a single visible paste for `/v/[cuid]` with a safe author DTO
 * and server-computed `avatarUrl`.
 */
export const getVisiblePasteById = cache(async (cuid: string) => {
  const paste = await client.paste.findFirst({
    where: {
      id: cuid,
      ...visiblePasteWhere()
    },
    include: {
      user: {
        select: SAFE_PASTE_AUTHOR_SELECT
      }
    }
  })
  if (!paste) return null
  return {
    ...paste,
    authorAvatarUrl: buildUserAvatarUrl(paste.user?.email, paste.user?.avatar)
  }
})

/**
 * Fetches a single visible paste for `/v/[cuid]/raw`.
 */
export const getVisibleRawPasteById = cache(async (cuid: string) => {
  return client.paste.findFirst({
    where: {
      id: cuid,
      ...visiblePasteWhere()
    }
  })
})

/**
 * Lists unexpired, non-deleted snippets owned by `userId`.
 */
export const getUserVisibleSnippets = cache(async (userId: string) => {
  return client.paste.findMany({
    where: {
      userId,
      ...visiblePasteWhere()
    },
    orderBy: {
      createdAt: 'desc'
    },
    select: {
      id: true,
      title: true,
      createdAt: true,
      expiredAt: true,
      description: true,
      syntax: true,
      type: true,
      content: false
    }
  })
})
