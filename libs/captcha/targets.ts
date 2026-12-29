import { z } from 'zod'
import { commentId } from '@/libs/comments/validation'
const pasteId = z.string().min(1).max(128)
export const contentTarget = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('snippet') }),
  z.strictObject({ kind: z.literal('gist') }),
  z.strictObject({ kind: z.literal('upgrade'), pasteId }),
  z.strictObject({ kind: z.literal('commit'), pasteId }),
  z.strictObject({
    kind: z.literal('revert'),
    pasteId,
    targetVersion: z.int().positive()
  }),
  z.strictObject({
    kind: z.literal('comment'),
    pasteId,
    replyId: commentId.optional()
  }),
  z.strictObject({ kind: z.literal('edit'), pasteId, commentId })
])
export type ContentTarget = z.infer<typeof contentTarget>
