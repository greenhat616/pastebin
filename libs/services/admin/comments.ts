import 'server-only'
import { appTable } from '@/libs/prisma/client'
import { commentId } from '@/libs/comments/validation'
import { z } from 'zod'
import { govern, stale, evidence } from './governance'

export const commentSchema = z.strictObject({
  ...evidence,
  targetId: commentId,
  pasteId: z.string().min(1).max(128),
  expectedVersion: z.int().positive()
})
export function moderateComment(
  input: z.infer<typeof commentSchema>,
  action: 'comment.hide' | 'comment.unhide' | 'comment.delete'
) {
  return govern('comments', input, async (tx) => {
    const id = BigInt(input.targetId)
    const { pasteId, expectedVersion: version } = input
    await tx.$queryRaw`SELECT id FROM ${appTable('pastes')} WHERE id=${pasteId} FOR SHARE`
    const row = await tx.comment.findFirst({
      where: { id, pasteId, version },
      select: { hiddenAt: true, deletedAt: true, parentId: true }
    })
    if (!row) stale()
    const erase = action === 'comment.delete'
    const hide = action === 'comment.hide'
    // Only a hidden root may have its thread reopened after erasure.
    if (
      row.deletedAt &&
      !(action === 'comment.unhide' && row.parentId === null && row.hiddenAt)
    )
      stale()
    if (!erase && hide === !!row.hiddenAt) stale()
    const result = await tx.comment.updateMany({
      where: {
        id,
        pasteId,
        version,
        deletedAt: row.deletedAt,
        hiddenAt: row.hiddenAt
      },
      data: {
        version: { increment: 1 },
        ...(erase
          ? {
              deletedAt: new Date(),
              content: '',
              anchorSnippet: null,
              mentions: []
            }
          : { hiddenAt: hide ? new Date() : null })
      }
    })
    if (result.count !== 1) stale()
    if (erase)
      await tx.notification.deleteMany({ where: { pasteId, commentId: id } })
    return {
      action,
      pasteId,
      targetId: input.targetId,
      before: { version, hidden: !!row.hiddenAt, deleted: !!row.deletedAt },
      after: {
        version: version + 1,
        hidden: erase ? !!row.hiddenAt : hide,
        deleted: erase || !!row.deletedAt
      }
    }
  })
}
