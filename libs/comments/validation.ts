import { proofSchema } from '@/libs/captcha/proof'
import { z } from 'zod'
import { MAX_LINE_SPAN, MAX_COMMENT_LENGTH } from './shared'

export const commentId = z
  .string()
  .regex(/^[1-9]\d{0,18}$/)
  .refine(
    (id) => id.length < 19 || (id.length === 19 && id <= '9223372036854775807')
  )
const pasteId = z.string().min(1).max(128)
const version = z.int().positive()
const body = {
  captcha: proofSchema.optional(),
  pasteId,
  content: z
    .string()
    .min(1)
    .max(MAX_COMMENT_LENGTH)
    .refine((v) => !!v.trim() && !v.includes('\0')),
  mentionedUserIds: z.array(z.string().min(1).max(128)).max(10).default([])
}
export const createInput = z
  .object({
    ...body,
    clientMutationId: z.uuidv4(),
    replyToCommentId: commentId.optional(),
    targetFileId: z
      .string()
      .regex(/^[\w-]{1,32}$/)
      .optional(),
    targetFilename: z.string().min(1).max(255).optional(),
    targetRevision: version.optional(),
    lineStart: z.int32().positive().optional(),
    lineEnd: z.int32().positive().optional()
  })
  .refine(
    ({
      lineStart,
      lineEnd,
      targetFileId,
      targetFilename,
      targetRevision,
      replyToCommentId
    }) =>
      (lineStart === undefined && lineEnd === undefined) ||
      (lineStart !== undefined &&
        lineEnd !== undefined &&
        lineEnd >= lineStart &&
        lineEnd - lineStart <= MAX_LINE_SPAN &&
        Boolean(
          replyToCommentId ||
          (targetRevision && (targetFileId || targetFilename))
        ))
  )
export const updateInput = z.object({
  ...body,
  commentId,
  expectedVersion: version
})
export const deleteInput = z.object({
  pasteId,
  commentId,
  expectedVersion: version
})
export const resolveInput = deleteInput.extend({ resolved: z.boolean() })
export const candidatesInput = z.object({ pasteId, query: z.string().max(64) })
