import { buildUserAvatarUrl } from '@/libs/auth/avatar'
import client, { pasteTable } from '@/libs/prisma/client'
import { isPasteVisible, visiblePasteWhere } from '@/libs/prisma/visibility'
import { env } from '@/env.mjs'
import type { ShikiDiffToken } from '@/libs/diff'
import { codeToHTMLWithTransformers, tokenizeCodeLines } from '@/libs/shiki'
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

export type RenderedPasteFile = Content & {
  renderedHtml?: string
  tokens?: ShikiDiffToken[][] | null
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
  files: RenderedPasteFile[]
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
  files: Content[]
  authorId: string | null
  createdAt: string
}

export type UserVisibleSnippetDTO = {
  fileCount: number
  filenames: string[]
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

  const contents = (paste.content ?? []) as Content[]
  const firstContent = contents[0]
  if (!firstContent) return null
  const files = await Promise.all(
    contents.map(async (file) => ({
      ...file,
      ...(file.filename && (env.COMMENTS_PROVIDER ?? 'builtin') === 'builtin'
        ? { tokens: await tokenizeCodeLines(file.content, file.syntax) }
        : {
            renderedHtml: await codeToHTMLWithTransformers(file.content, {
              lang: file.syntax
            })
          })
    }))
  )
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
    files,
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
      return {
        id: rev.id,
        pasteId: rev.pasteId,
        version: rev.version,
        shortHash: rev.shortHash,
        message: rev.message,
        title: rev.title,
        description: rev.description,
        syntax: rev.syntax,
        files: (rev.content ?? []) as Content[],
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
    return client.$queryRaw<UserVisibleSnippetDTO[]>`
    SELECT id, title, description, excerpt, syntax, type,
      current_version AS "currentVersion", created_at AS "createdAt",
      updated_at AS "updatedAt", expired_at AS "expiredAt",
      jsonb_array_length(content) AS "fileCount",
      array_remove(ARRAY[content->0->>'filename',content->1->>'filename',content->2->>'filename'], NULL) AS filenames
    FROM ${pasteTable()}
    WHERE user_id = ${userId} AND deleted_at IS NULL
      AND (expired_at IS NULL OR expired_at > ${new Date()})
    ORDER BY created_at DESC`
  }
)

// The board filters its three visible labels locally. Only fetch matching IDs
// for overflow filenames. strpos keeps % and _ literal in filename searches.
export async function searchExtraFilenames(userId: string, query: string) {
  const matches = await client.$queryRaw<{ id: string }[]>`
 SELECT id FROM ${pasteTable()}
 WHERE user_id = ${userId} AND deleted_at IS NULL
 AND (expired_at IS NULL OR expired_at > ${new Date()})
 AND jsonb_array_length(content)>3
 AND EXISTS (
 SELECT 1 FROM jsonb_array_elements(content) WITH ORDINALITY AS f(file,idx)
 WHERE idx>3 AND strpos(lower(file->>'filename'), lower(${query}))>0
 )`
  return matches.map((row) => row.id)
}
