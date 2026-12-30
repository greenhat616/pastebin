import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import client, { appTable, pasteTable } from '@/libs/prisma/client'
import { getVisiblePasteById } from '@/libs/dal/paste'
import { mapLines } from '@/libs/comments/lines'
import {
  visibleCommentWhere,
  visiblePasteWhere
} from '@/libs/prisma/visibility'
import { commentsTag } from '@/libs/comments/cache'
import {
  renderComment,
  SANITIZER_POLICY_VERSION
} from '@/libs/comments/markdown'
import { publicName } from '@/libs/comments/shared'
import { codeToHTML } from '@/libs/shiki'
import { detectSyntax } from '@/libs/shiki/languages'
import type { CommentItem } from '@/libs/comments/types'

// Cache only expensive Markdown conversion. Membership, visibility, profile and ownership stay live.
async function cachedBody(
  pasteId: string,
  _id: string,
  _version: number,
  _policy: string,
  content: string
) {
  'use cache'
  cacheTag(commentsTag(pasteId))
  cacheLife('hours')
  return renderComment(content)
}

async function cachedSnippet(pasteId: string, filename: string, code: string) {
  'use cache'
  cacheTag(commentsTag(pasteId))
  cacheLife('hours')
  return codeToHTML(code, { lang: detectSyntax(filename) })
}

export async function getPasteComments(
  pasteId: string,
  viewer?: string
): Promise<CommentItem[] | null> {
  const paste = await client.paste.findFirst({
    where: { id: pasteId, ...visiblePasteWhere() },
    select: { userId: true, currentVersion: true }
  })
  if (!paste) return null
  const comments = await client.comment.findMany({
    where: { pasteId, ...visibleCommentWhere(), paste: visiblePasteWhere() },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: {
      user: { select: { id: true, name: true, avatar: true } },
      replyToUser: { select: { id: true, name: true } }
    }
  })
  const items: CommentItem[] = await Promise.all(
    comments.map(async (c) => ({
      id: c.id.toString(),
      parentId: c.parentId?.toString() ?? null,
      replyName: c.replyToUser ? publicName(c.replyToUser) : null,
      name: publicName(c.user),
      avatarUrl: c.user.avatar,
      mine: c.userId === viewer,
      author: c.userId === paste.userId,
      html: await cachedBody(
        pasteId,
        c.id.toString(),
        c.version,
        SANITIZER_POLICY_VERSION,
        c.content
      ),
      content: c.content,
      mentions: c.userId === viewer ? c.mentions : [],
      version: c.version,
      createdAt: c.createdAt.toISOString(),
      edited: !!c.editedAt,
      lineStart: c.lineStart,
      lineEnd: c.lineEnd,
      lineSide: c.lineSide,
      anchorSnippet: c.anchorSnippet,
      snippetHtml:
        !c.parentId &&
        c.anchorSnippet &&
        c.anchorSnippet.length <= 4096 &&
        c.targetFilename
          ? await cachedSnippet(
              pasteId,
              c.targetFilename,
              c.anchorSnippet
            ).catch(() => undefined)
          : undefined,
      resolved: !!c.resolvedAt,
      canResolve:
        !!viewer &&
        !c.parentId &&
        !!c.lineStart &&
        (viewer === c.userId || viewer === paste.userId),
      targetFilename: c.targetFilename,
      targetFileId: c.targetFileId,
      targetRevision: c.targetRevision
    }))
  )
  await projectLineAnchors(pasteId, paste.currentVersion, items)
  return items
}

// Only the viewer-filtered discussion can request projections. Keep historical
// text server-side, map each distinct source once and bound each SQL result.
async function projectLineAnchors(
  pasteId: string,
  revision: number,
  items: CommentItem[]
) {
  const groups = new Map<string, CommentItem[]>()
  for (const item of items) {
    const {
      targetRevision,
      targetFileId,
      lineStart,
      lineEnd,
      lineSide,
      targetFilename
    } = item
    if (
      !targetRevision ||
      targetRevision >= revision ||
      !targetFileId ||
      !targetFilename ||
      !lineStart ||
      !lineEnd ||
      lineSide
    )
      continue
    const key = targetRevision + ':' + targetFileId
    const matches = groups.get(key)
    if (matches) matches.push(item)
    else groups.set(key, [item])
  }
  if (!groups.size) return
  // During RSC rendering this is the request-cached row used by the code view.
  const head = await getVisiblePasteById(pasteId)
  if (!head || head.currentVersion !== revision) return
  const current = new Map(head.files.map((file) => [file.id, file.content]))
  const requested = Array.from(groups.values(), ([item]) => ({
    version: item.targetRevision,
    fid: item.targetFileId!
  })).filter(({ fid }) => current.has(fid))
  for (let i = 0; i < requested.length; i += 16) {
    const batch = JSON.stringify(requested.slice(i, i + 16))
    const rows = await client.$queryRaw<
      { version: number; fid: string; body: string }[]
    >`
      WITH selected AS MATERIALIZED (
        SELECT r.version, r.content, array_agg(wanted.fid) AS ids
        FROM jsonb_to_recordset(${batch}::jsonb) AS wanted(version int, fid text)
        JOIN ${appTable('paste_revisions')} r
          ON r.paste_id = ${pasteId} AND r.version = wanted.version
        JOIN ${pasteTable()} p ON p.id = r.paste_id
        WHERE p.deleted_at IS NULL AND (p.expired_at IS NULL OR p.expired_at > ${new Date()})
          AND p.current_version = ${revision}
        GROUP BY r.id
      )
      SELECT version, file->>'id' AS fid, file->>'content' AS body
      FROM selected CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(content) = 'array' THEN content ELSE '[]'::jsonb END
      ) AS f(file)
      WHERE file->>'id' = ANY(ids)`
    for (const { version, fid, body } of rows) {
      if (typeof body !== 'string') continue
      const map = mapLines(body, current.get(fid)!)
      for (const item of groups.get(version + ':' + fid) ?? []) {
        const mapped = map({
          lineStart: item.lineStart!,
          lineEnd: item.lineEnd!
        })
        if (mapped) item.mappedLine = { revision, ...mapped }
      }
    }
  }
}
