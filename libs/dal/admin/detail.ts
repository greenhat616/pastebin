import 'server-only'
import { ActionError } from '@/libs/action-error'
import { commentId as numericId } from '@/libs/comments/validation'
import client from '@/libs/prisma/client'
import { z } from 'zod'
import { requireConsoleAdmin, requireWrites } from './console'

export const detailSchema = z.union([
  z.strictObject({
    area: z.enum(['users', 'pastes']),
    id: z.string().min(1).max(128)
  }),
  z.strictObject({ area: z.enum(['comments', 'announcements']), id: numericId })
])
function missing(): never {
  throw new ActionError('NOT_FOUND', 'errors.not_found')
}

export async function getAdminDetail({
  area,
  id
}: z.infer<typeof detailSchema>) {
  const { user } = await requireConsoleAdmin()
  requireWrites(area)
  if (area === 'users') {
    const row = await client.user.findUnique({
      where: { id, deletedAt: null },
      select: {
        name: true,
        email: true,
        role: true,
        isSuspend: true,
        updatedAt: true,
        createdAt: true
      }
    })
    if (!row) missing()
    const domain = row.email.split('@')[1]
    return {
      area,
      id,
      name: row.name && !row.name.includes('@') ? row.name.slice(0, 80) : null,
      email: domain ? row.email.charAt(0) + '•••@' + domain : '•••',
      self: user.id === id,
      role: row.role,
      suspended: row.isSuspend,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString()
    } as const
  }
  if (area === 'pastes') {
    const p = await client.paste.findUnique({
      where: { id },
      select: {
        userId: true,
        currentVersion: true,
        deletedAt: true,
        adminRemovedAt: true,
        expiredAt: true,
        updatedAt: true
      }
    })
    if (!p) missing()
    const expired = !!p.expiredAt && p.expiredAt <= new Date()
    const removed =
      !!p.adminRemovedAt &&
      p.adminRemovedAt.getTime() === p.deletedAt?.getTime()
    return {
      area,
      id,
      userId: p.userId,
      version: p.currentVersion,
      updatedAt: p.updatedAt.toISOString(),
      expired,
      removed,
      deleted: !!p.deletedAt
    } as const
  }
  if (area === 'comments') {
    const c = await client.comment.findUnique({
      where: { id: BigInt(id) },
      select: {
        pasteId: true,
        userId: true,
        parentId: true,
        version: true,
        hiddenAt: true,
        deletedAt: true,
        content: true
      }
    })
    if (!c) missing()
    return {
      area,
      id,
      pasteId: c.pasteId,
      userId: c.userId,
      root: !c.parentId,
      version: c.version,
      hidden: !!c.hiddenAt,
      deleted: !!c.deletedAt,
      excerpt: c.deletedAt ? '' : c.content.slice(0, 500)
    } as const
  }
  const a = await client.announcement.findUnique({
    where: { id: BigInt(id), deletedAt: null },
    select: {
      title: true,
      content: true,
      pinned: true,
      startsAt: true,
      endsAt: true,
      updatedAt: true
    }
  })
  if (!a) missing()
  return {
    area,
    id,
    title: a.title,
    content: a.content,
    pinned: a.pinned,
    startsAt: a.startsAt?.toISOString() ?? null,
    endsAt: a.endsAt?.toISOString() ?? null,
    updatedAt: a.updatedAt.toISOString()
  } as const
}
export type Detail = Awaited<ReturnType<typeof getAdminDetail>>
