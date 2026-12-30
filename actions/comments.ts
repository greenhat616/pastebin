'use server'

import { env } from '@/env.mjs'
import type { Prisma } from '@/generated/prisma/client'
import { invalidatePasteCommentsCache } from '@/libs/comments/cache'
import {
  analyzeForWrite,
  limitCandidates,
  participants
} from '@/libs/comments/participants'
import { reconcile } from '@/libs/comments/reconcile'
import { publicName } from '@/libs/comments/shared'
import type { Candidate, CommentAnchor } from '@/libs/comments/types'
import {
  candidatesInput,
  createInput,
  updateInput,
  resolveInput,
  deleteInput
} from '@/libs/comments/validation'
import client from '@/libs/prisma/client'
import { withActiveWriter, withPublisher } from '@/libs/dal/write-session'
import {
  visibleCommentWhere,
  visiblePasteWhere
} from '@/libs/prisma/visibility'
import { ActionError, authActionClient } from '@/libs/safe-action'
import {
  headFields,
  pasteContentStore
} from '@/libs/storage/paste-content-store'
import { headers } from 'next/headers'

function missing(): never {
  throw new ActionError('NOT_FOUND', 'comments.unavailable')
}

const builtin = authActionClient.use(({ next }) => {
  if ((env.COMMENTS_PROVIDER ?? 'builtin') !== 'builtin') missing()
  return next()
})

async function visible(tx: Prisma.TransactionClient, id: string) {
  const paste = await tx.paste.findFirst({
    where: { id, ...visiblePasteWhere() },
    select: { userId: true, currentVersion: true }
  })
  return paste ?? missing()
}

export const listPasteMentionCandidatesAction = builtin
  .metadata({ actionName: 'listPasteMentionCandidates' })
  .inputSchema(candidatesInput)
  .action(
    async ({ parsedInput: { pasteId, query }, ctx }): Promise<Candidate[]> => {
      const h = await headers()
      limitCandidates(
        ctx.user.id,
        h.get('x-real-ip') ??
          h.get('x-forwarded-for')?.split(',')[0]?.trim() ??
          ''
      )
      const { userId } = await visible(client, pasteId)
      const users = await client.user.findMany({
        where: {
          ...participants(pasteId, userId),
          NOT: { name: { contains: '@' } },
          ...(query
            ? {
                name: {
                  contains: query.replace(/[\\%_]/g, '\\$&'),
                  mode: 'insensitive'
                }
              }
            : {})
        },
        select: { name: true, id: true, avatar: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: 8
      })
      return users.map((u) => ({
        userId: u.id,
        displayName: publicName(u),
        shortPublicId: u.id.slice(-4),
        roleTag: u.id === userId ? 'author' : 'participant',
        avatarUrl: u.avatar
      }))
    }
  )

export const createCommentAction = builtin
  .metadata({ actionName: 'createComment' })
  .inputSchema(createInput)
  .action(async ({ parsedInput: input, ctx }) => {
    const {
      pasteId,
      content,
      clientMutationId,
      replyToCommentId,
      targetFileId,
      targetFilename,
      targetRevision
    } = input
    const userId = ctx.user.id
    const replay = async (tx: Prisma.TransactionClient) => {
      const existing = await tx.comment.findFirst({
        where: {
          clientMutationId,
          pasteId,
          userId,
          ...visibleCommentWhere(),
          paste: visiblePasteWhere()
        },
        select: { id: true }
      })
      return existing?.id.toString()
    }
    const id = await withPublisher(
      ctx,
      { kind: 'comment', pasteId, replyId: replyToCommentId },
      input.captcha,
      async (tx) => {
        const paste = await visible(tx, pasteId)
        const existing = await replay(tx)
        if (existing) return existing

        let anchor: CommentAnchor = {
          lineStart: null,
          lineEnd: null,
          lineSide: null,
          anchorSnippet: null,
          targetFileId: null,
          targetRevision: null,
          targetFilename: null
        }
        let parentId: bigint | null = null
        let replyToUserId: string | null = null
        if (replyToCommentId) {
          const target = await tx.comment.findFirst({
            where: {
              id: BigInt(replyToCommentId),
              pasteId,
              ...visibleCommentWhere(),
              paste: visiblePasteWhere()
            }
          })
          if (!target) missing()
          parentId = target.parentId ?? target.id
          replyToUserId = target.userId
          // Replies always use the root's immutable anchor, even when replying to a reply.
          const root = target.parentId
            ? await tx.comment.findFirst({
                where: { id: parentId, pasteId, parentId: null, hiddenAt: null }
              })
            : target
          if (!root) missing()
          anchor = {
            targetFileId: root.targetFileId,
            targetRevision: root.targetRevision,
            targetFilename: root.targetFilename,
            lineStart: root.lineStart,
            lineEnd: root.lineEnd,
            lineSide: root.lineSide,
            anchorSnippet: root.anchorSnippet
          }
        } else if (targetFileId || targetFilename) {
          const row = await tx.paste.findFirst({
            where: {
              id: pasteId,
              ...visiblePasteWhere(),
              currentVersion: paste.currentVersion
            },
            select: headFields
          })
          if (!row) missing()
          const files = await pasteContentStore.head(
            tx,
            row,
            targetFileId
              ? { fileId: targetFileId }
              : { filename: targetFilename! }
          )
          const file = files.find((f) =>
            targetFileId
              ? f.id === targetFileId
              : !f.id &&
                targetRevision === paste.currentVersion &&
                f.filename === targetFilename
          )
          if (!file?.filename) missing()
          const { lineStart, lineEnd } = input
          if (lineStart && lineEnd) {
            const lines = file.content.split(/\r?\n/)
            if (
              targetRevision !== paste.currentVersion ||
              lineEnd > lines.length
            )
              throw new ActionError('CONFLICT', 'comments.stale_lines')
            anchor.lineStart = lineStart
            anchor.lineEnd = lineEnd
            anchor.anchorSnippet = lines
              .slice(lineStart - 1, Math.min(lineEnd, lineStart + 7))
              .join('\n')
          }
          anchor = {
            ...anchor,
            targetFileId: file.id ?? null,
            targetRevision: paste.currentVersion,
            targetFilename: file.filename
          }
        }
        const { mentions, excerpt } = await analyzeForWrite(
          tx,
          input,
          paste.userId
        )
        // ON CONFLICT DO NOTHING also handles two concurrent retries of the same request.
        const [created] = await tx.comment.createManyAndReturn({
          data: [
            {
              ...anchor,
              userId,
              pasteId,
              content,
              mentions,
              clientMutationId,
              parentId,
              replyToUserId
            }
          ],
          skipDuplicates: true
        })
        if (!created) return (await replay(tx)) ?? missing()
        await reconcile(tx, created, paste.userId, excerpt)
        return created.id.toString()
      },
      replay
    )
    invalidatePasteCommentsCache(pasteId)
    return { id }
  })

export const updateCommentAction = builtin
  .metadata({ actionName: 'updateComment' })
  .inputSchema(updateInput)
  .action(async ({ parsedInput: input, ctx }) => {
    const { pasteId, commentId, expectedVersion, content } = input
    await withPublisher(
      ctx,
      { kind: 'edit', pasteId, commentId },
      input.captcha,
      async (tx) => {
        const paste = await visible(tx, pasteId)
        const { mentions, excerpt } = await analyzeForWrite(
          tx,
          input,
          paste.userId
        )
        const [comment] = await tx.comment.updateManyAndReturn({
          where: {
            id: BigInt(commentId),
            pasteId,
            userId: ctx.user.id,
            ...visibleCommentWhere(),
            paste: visiblePasteWhere(),
            version: expectedVersion
          },
          data: {
            content,
            mentions,
            editedAt: new Date(),
            version: { increment: 1 }
          }
        })
        if (!comment)
          throw new ActionError('CONFLICT', 'comments.edit_conflict')
        await reconcile(tx, comment, paste.userId, excerpt)
      }
    )
    invalidatePasteCommentsCache(pasteId)
    return { id: commentId }
  })

export const deleteCommentAction = builtin
  .metadata({ actionName: 'deleteComment' })
  .inputSchema(deleteInput)
  .action(
    async ({ parsedInput: { pasteId, commentId, expectedVersion }, ctx }) => {
      await withActiveWriter(ctx.session, async (tx) => {
        await visible(tx, pasteId)
        const id = BigInt(commentId)
        const result = await tx.comment.updateMany({
          where: {
            id,
            pasteId,
            userId: ctx.user.id,
            version: expectedVersion,
            deletedAt: null
          },
          data: {
            deletedAt: new Date(),
            content: '',
            anchorSnippet: null,
            mentions: [],
            version: { increment: 1 }
          }
        })
        if (!result.count)
          throw new ActionError('CONFLICT', 'comments.edit_conflict')
        await tx.notification.deleteMany({ where: { pasteId, commentId: id } })
      })
      invalidatePasteCommentsCache(pasteId)
      return { id: commentId }
    }
  )

export const resolveCommentThreadAction = builtin
  .metadata({ actionName: 'resolveCommentThread' })
  .inputSchema(resolveInput)
  .action(
    async ({
      parsedInput: { pasteId, commentId, expectedVersion, resolved },
      ctx
    }) => {
      await withActiveWriter(ctx.session, async (tx) => {
        const paste = await visible(tx, pasteId)
        const { count } = await tx.comment.updateMany({
          where: {
            id: BigInt(commentId),
            pasteId,
            parentId: null,
            ...visibleCommentWhere(),
            paste: visiblePasteWhere(),
            lineStart: { not: null },
            version: expectedVersion,
            ...(paste.userId === ctx.user.id ? {} : { userId: ctx.user.id })
          },
          data: {
            resolvedAt: resolved ? new Date() : null,
            resolvedById: resolved ? ctx.user.id : null,
            version: { increment: 1 }
          }
        })
        if (!count) throw new ActionError('CONFLICT', 'comments.edit_conflict')
      })
      invalidatePasteCommentsCache(pasteId)
      return { id: commentId }
    }
  )
