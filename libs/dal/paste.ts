import { buildUserAvatarUrl } from '@/libs/auth/avatar'
import client from '@/libs/prisma/client'
import { isPasteVisible, visiblePasteWhere } from '@/libs/prisma/visibility'
import { codeToHTMLWithTransformers } from '@/libs/shiki'
import type { Content } from '@/libs/validation/paste'
import { cacheLife, cacheTag, revalidateTag } from 'next/cache'
import { cache } from 'react'
import 'server-only'

export const SAFE_PASTE_AUTHOR_SELECT = {
  id: true,
  email: true,
  name: true,
  avatar: true
} as const

export function pasteCacheTag(cuid: string): string {
  return `paste-${cuid}`
}

export type CachedRenderedPaste = {
  id: string
  title: string
  description: string | null
  excerpt: string | null
  poster: string
  type: number
  syntax: string
  currentVersion: number
  userId: string | null
  rawContent: string
  renderedHtml: string
  createdAt: string
  updatedAt: string
  expiredAt: string | null
  deletedAt: string | null
  authorAvatarUrl: string
}

export type PasteRevisionDTO = {
  id: string
  pasteId: string
  version: number
  shortHash: string
  message: string
  title: string
  description: string | null
  syntax: string
  content: string
  authorId: string | null
  createdAt: string
}

export type UserVisibleSnippetDTO = {
  id: string
  title: string
  description: string | null
  excerpt: string | null
  syntax: string
  type: number
  currentVersion: number
  createdAt: Date
  updatedAt: Date
  expiredAt: Date | null
}

/**
 * Cached read path for Paste content + Shiki syntax highlighting.
 * Tagged with `paste-${cuid}` for instant invalidation on commit/revert/upgrade/delete.
 *
 * IMPORTANT: Callers must ALWAYS go through `getVisibleRenderedPaste()` so
 * `expiredAt > now` is enforced in the uncached request layer on every hit.
 */
export async function getCachedRenderedPaste(
  cuid: string
): Promise<CachedRenderedPaste | null> {
  'use cache'
  cacheTag(pasteCacheTag(cuid))
  cacheLife('hours')

  const paste = await client.paste.findFirst({
    where: {
      id: cuid,
      deletedAt: null
    },
    include: {
      user: {
        select: SAFE_PASTE_AUTHOR_SELECT
      }
    }
  })
  if (!paste) return null

  const firstContent = ((paste.content as Content[]) ?? [])[0]
  if (!firstContent) return null

  const renderedHtml = await codeToHTMLWithTransformers(firstContent.content, {
    lang: firstContent.syntax
  })

  return {
    id: paste.id,
    title: paste.title ?? '',
    description: paste.description ?? null,
    excerpt: paste.excerpt ?? null,
    poster: paste.poster,
    type: paste.type,
    syntax: firstContent.syntax || paste.syntax,
    currentVersion: paste.currentVersion ?? 1,
    userId: paste.userId ?? null,
    rawContent: firstContent.content,
    renderedHtml,
    createdAt: paste.createdAt.toISOString(),
    updatedAt: (paste.updatedAt ?? paste.createdAt).toISOString(),
    expiredAt: paste.expiredAt ? paste.expiredAt.toISOString() : null,
    deletedAt: paste.deletedAt ? paste.deletedAt.toISOString() : null,
    authorAvatarUrl: buildUserAvatarUrl(paste.user?.email, paste.user?.avatar)
  }
}

/**
 * Request-layer guard around `getCachedRenderedPaste()`:
 * Reads the cached paste & highlighted HTML, then strictly checks
 * `deletedAt === null` and `expiredAt > now` in real time so expired pastes
 * can never outlive their TTL via cache.
 */
export async function getVisibleRenderedPaste(
  cuid: string,
  now: Date = new Date()
): Promise<CachedRenderedPaste | null> {
  const cached = await getCachedRenderedPaste(cuid)
  if (!cached) return null

  const visible = isPasteVisible(
    {
      deletedAt: cached.deletedAt ? new Date(cached.deletedAt) : null,
      expiredAt: cached.expiredAt ? new Date(cached.expiredAt) : null
    },
    now
  )
  if (!visible) return null
  return cached
}

/**
 * Immediately purges the cached read-path entry for a paste upon mutation/deletion.
 */
export function invalidatePasteCache(cuid: string): void {
  revalidateTag(pasteCacheTag(cuid), { expire: 0 })
}

/**
 * Fetches ordered revision snapshots (newest first) for a paste.
 */
export const getPasteRevisions = cache(
  async (pasteId: string): Promise<PasteRevisionDTO[]> => {
    const revisions = await client.pasteRevision.findMany({
      where: { pasteId },
      orderBy: { version: 'desc' }
    })

    return revisions.map((rev) => {
      const firstContent = ((rev.content as Content[]) ?? [])[0]
      return {
        id: rev.id,
        pasteId: rev.pasteId,
        version: rev.version,
        shortHash: rev.shortHash,
        message: rev.message,
        title: rev.title,
        description: rev.description,
        syntax: rev.syntax,
        content: firstContent?.content ?? '',
        authorId: rev.authorId,
        createdAt: rev.createdAt.toISOString()
      }
    })
  }
)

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
 * Explicitly excludes `content` to keep list queries fast and lightweight.
 */
export const getUserVisibleSnippets = cache(
  async (userId: string): Promise<UserVisibleSnippetDTO[]> => {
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
        description: true,
        excerpt: true,
        syntax: true,
        type: true,
        currentVersion: true,
        createdAt: true,
        updatedAt: true,
        expiredAt: true,
        content: false
      }
    })
  }
)
