import { buildUserAvatarUrl } from '@/libs/auth/avatar'
import { requireActiveSession } from '@/libs/dal/admin/auth'
import client, { pasteTable } from '@/libs/prisma/client'
import { isPasteVisible, visiblePasteWhere } from '@/libs/prisma/visibility'
import { env } from '@/env.mjs'
import type { ShikiDiffToken } from '@/libs/diff'
import { codeToHTMLWithTransformers, tokenizeCodeLines } from '@/libs/shiki'
import type { Content } from '@/libs/validation/paste'
import { cacheLife, cacheTag, io, revalidateTag } from 'next/cache'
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

// Shared by generateMetadata and the page within one React server render.
// Keep the clock and the visibility query outside all persistent cache scopes.
export const getVisiblePasteById = cache(async (cuid: string) => {
  await io()
  const now = new Date()
  const paste = await client.paste.findFirst({
    where: {
      id: cuid,
      ...visiblePasteWhere(now)
    },
    include: {
      user: {
        select: SAFE_PASTE_AUTHOR_SELECT
      }
    }
  })
  if (!paste || !isPasteVisible(paste) || !Array.isArray(paste.content)) {
    return null
  }
  const { user, content, ...record } = paste
  const files = content as Content[]
  if (!files[0]) return null
  return {
    ...record,
    files,
    syntax: files[0].syntax || paste.syntax,
    authorAvatarUrl: buildUserAvatarUrl(user?.email, user?.avatar)
  }
})

async function highlightFile(
  cuid: string,
  content: string,
  syntax: string,
  format: 'tokens' | 'html'
) {
  'use cache'
  cacheTag(pasteCacheTag(cuid))
  cacheLife('hours')
  if (format === 'tokens') {
    return { tokens: await tokenizeCodeLines(content, syntax) }
  }
  return {
    renderedHtml: await codeToHTMLWithTransformers(content, { lang: syntax })
  }
}

export async function getVisibleRenderedPaste(
  cuid: string
): Promise<CachedRenderedPaste | null> {
  const paste = await getVisiblePasteById(cuid)
  if (!paste) return null
  const files = await Promise.all(
    paste.files.map(async (file) => ({
      ...file,
      ...(await highlightFile(
        cuid,
        file.content,
        file.syntax,
        file.filename && (env.COMMENTS_PROVIDER ?? 'builtin') === 'builtin'
          ? 'tokens'
          : 'html'
      ))
    }))
  )
  // Recheck the live row after highlighting, including concurrent removals.
  if (
    !isPasteVisible(paste) ||
    !(await client.paste.findFirst({
      where: { id: cuid, ...visiblePasteWhere() },
      select: { id: true }
    }))
  )
    return null
  return {
    id: paste.id,
    title: paste.title ?? '',
    description: paste.description ?? null,
    excerpt: paste.excerpt ?? null,
    poster: paste.poster,
    type: paste.type,
    syntax: paste.syntax,
    currentVersion: paste.currentVersion ?? 1,
    userId: paste.userId ?? null,
    files,
    createdAt: paste.createdAt.toISOString(),
    updatedAt: (paste.updatedAt ?? paste.createdAt).toISOString(),
    expiredAt: paste.expiredAt ? paste.expiredAt.toISOString() : null,
    deletedAt: paste.deletedAt ? paste.deletedAt.toISOString() : null,
    authorAvatarUrl: paste.authorAvatarUrl
  }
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
      where: { pasteId, paste: visiblePasteWhere() },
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
    if ((await requireActiveSession()).user.id !== userId) return []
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
  if ((await requireActiveSession()).user.id !== userId) return []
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
