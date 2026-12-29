import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import client from '@/libs/prisma/client'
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
    select: { userId: true }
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
  return Promise.all(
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
}
