import 'server-only'
import { appTable } from '@/libs/prisma/client'
import { ActionError } from '@/libs/action-error'
import { commentId as numericId } from '@/libs/comments/validation'
import { z } from 'zod'
import { govern, stale, versioned, evidence } from './governance'

export const noticeTarget = z.strictObject({
  ...versioned,
  targetId: numericId
})
const fields = {
  title: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[^\p{Cc}]+$/u),
  content: z
    .string()
    .trim()
    .min(1)
    .max(3000)
    .refine((s) => !s.includes('\0')),
  pinned: z.boolean()
}
const create = z.strictObject({
  ...evidence,
  ...fields,
  targetId: z.null(),
  expectedUpdatedAt: z.null()
})
export const noticeSchema = z.union([create, noticeTarget.extend(fields)])
export const publishSchema = noticeTarget.extend({
  ...fields,
  startsAt: z.iso.datetime().nullable(),
  endsAt: z.iso.datetime().nullable()
})

type Command =
  | { action: 'announcement.save'; input: z.infer<typeof noticeSchema> }
  | { action: 'announcement.publish'; input: z.infer<typeof publishSchema> }
  | {
      action: 'announcement.stop' | 'announcement.delete'
      input: z.infer<typeof noticeTarget>
    }

const select = {
  id: true,
  pinned: true,
  deletedAt: true,
  startsAt: true,
  endsAt: true,
  updatedAt: true
}
type Row = {
  pinned: boolean
  deletedAt: Date | null
  startsAt: Date | null
  endsAt: Date | null
}
function state(row: Row) {
  return {
    pinned: row.pinned,
    deleted: !!row.deletedAt,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null
  }
}

export function changeNotice({ action, input }: Command) {
  return govern('announcements', input, async (tx) => {
    const text =
      'title' in input
        ? { title: input.title, content: input.content, pinned: input.pinned }
        : undefined
    if (input.targetId === null) {
      const draft = await tx.announcement.create({
        data: {
          title: input.title,
          content: input.content,
          pinned: input.pinned
        },
        select
      })
      return {
        action,
        targetId: String(draft.id),
        before: { exists: false },
        after: state(draft)
      }
    }
    const id = BigInt(input.targetId)
    await tx.$queryRaw`SELECT id FROM ${appTable('announcements')} WHERE id=${id} FOR UPDATE`
    const row = await tx.announcement.findUnique({ where: { id }, select })
    if (
      !row ||
      row.deletedAt ||
      +row.updatedAt !== Date.parse(input.expectedUpdatedAt)
    )
      stale()
    const now = new Date()
    let schedule = {}
    if ('startsAt' in input) {
      const startsAt = input.startsAt ? new Date(input.startsAt) : now
      const endsAt = input.endsAt ? new Date(input.endsAt) : null
      if (endsAt && (endsAt <= startsAt || endsAt <= now))
        throw new ActionError('VALIDATION_FAILED', 'admin.edit.windowError')
      schedule = { startsAt, endsAt }
    } else if (action === 'announcement.stop') {
      if (!row.startsAt || (row.endsAt && row.endsAt <= now)) stale()
      schedule = { startsAt: null, endsAt: now }
    } else if (action === 'announcement.delete') {
      schedule = { deletedAt: now }
    }
    const after = await tx.announcement.update({
      where: { id },
      data: {
        ...text,
        ...schedule,
        updatedAt: new Date(Math.max(+now, +row.updatedAt + 1))
      },
      select
    })
    return {
      action,
      targetId: input.targetId,
      before: state(row),
      after: state(after)
    }
  })
}
