import 'server-only'
import { Prisma } from '@/generated/prisma/client'
import { requireAdmin } from '@/libs/dal/admin/auth'
import { requireWrites } from '@/libs/dal/admin/console'
import client, { pasteTable } from '@/libs/prisma/client'
import { isPasteVisible } from '@/libs/prisma/visibility'
import { completeRefresh, enqueueRefresh } from '../tasks/refresh'
import { evidence, stale } from './governance'
import { lockAdmin, lockRequest } from './locks'
import { z } from 'zod'

const target = z.strictObject({
  id: z.string().min(1).max(128),
  expectedUpdatedAt: z.iso.datetime(),
  expectedVersion: z.int().positive()
})
export const batchSchema = z.strictObject({
  ...evidence,
  operation: z.enum(['remove', 'restore']),
  items: z
    .array(target)
    .min(1)
    .max(50)
    .refine((items) => new Set(items.map((r) => r.id)).size === items.length)
})
export type Target = z.infer<typeof target>
type Row = {
  id: string
  updatedAt: Date
  currentVersion: number
  expiredAt: Date | null
  deletedAt: Date | null
  adminRemovedAt: Date | null
}

export async function moderateBatch(input: z.infer<typeof batchSchema>) {
  const { session, user } = await requireAdmin({ fresh: true })
  requireWrites('pastes')
  const { requestId, reason, operation, items } = batchSchema.parse(input)
  const restore = operation === 'restore'
  const action = restore ? 'paste.batchRestore' : 'paste.batchRemove'
  const identity = { actorKind: 'admin', actorId: user.id, requestId }
  const ids = items.map((row) => row.id).sort()
  const result = await client.$transaction(async (tx) => {
    await lockAdmin(tx, session)
    await lockRequest(tx, requestId)
    const previous = await tx.adminAuditLog.findMany({
      where: identity,
      select: { targetId: true, action: true, reason: true, beforeState: true }
    })
    if (previous.length) {
      const records = previous.filter(
        (e) => e.action !== 'cache.pending' && e.action !== 'cache.done'
      )
      if (records.length !== items.length) stale()
      for (const item of items) {
        const old = records.find((e) => e.targetId === item.id)
        const state = old?.beforeState
        if (
          !old ||
          old.action !== action ||
          old.reason !== reason ||
          !state ||
          typeof state !== 'object' ||
          Array.isArray(state) ||
          state.version !== item.expectedVersion ||
          state.updatedAt !== item.expectedUpdatedAt
        )
          stale()
      }
      return {
        conflicts: [] as string[],
        pending: !previous.some((r) => r.action === 'cache.done')
      }
    }
    const rows = await tx.$queryRaw<Row[]>`
 SELECT id,updated_at AS "updatedAt",current_version AS "currentVersion",
 expired_at AS "expiredAt",deleted_at AS "deletedAt",admin_removed_at AS "adminRemovedAt"
 FROM ${pasteTable()} WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`
    const now = new Date()
    const conflicts = items
      .filter((item) => {
        const row = rows.find((r) => r.id === item.id)
        if (
          !row ||
          row.updatedAt.toISOString() !== item.expectedUpdatedAt ||
          row.currentVersion !== item.expectedVersion
        )
          return true
        if (!restore) return !!row.adminRemovedAt || !isPasteVisible(row, now)
        return (
          !row.adminRemovedAt ||
          !row.deletedAt ||
          +row.deletedAt !== +row.adminRemovedAt ||
          !!(row.expiredAt && row.expiredAt <= now)
        )
      })
      .map((item) => item.id)
    if (conflicts.length) return { conflicts, pending: false }
    const stamp = restore ? null : now
    const updatedAt = new Date(
      Math.max(+now, ...rows.map((r) => +r.updatedAt + 1))
    )
    const changed = await tx.paste.updateMany({
      where: { id: { in: ids } },
      data: { adminRemovedAt: stamp, deletedAt: stamp, updatedAt }
    })
    if (changed.count !== ids.length) stale()
    await tx.adminAuditLog.createMany({
      data: items.map((item) => ({
        ...identity,
        action,
        reason,
        targetType: 'paste',
        targetId: item.id,
        beforeState: {
          version: item.expectedVersion,
          updatedAt: item.expectedUpdatedAt,
          removed: restore
        },
        afterState: { removed: !restore }
      }))
    })
    const job = await enqueueRefresh(tx, identity, {
      area: 'pastes',
      pasteIds: ids
    })
    return { conflicts, job }
  })
  const pending = result.job
    ? (await completeRefresh(result.job)).pending
    : result.pending
  return {
    ids: result.conflicts.length ? [] : ids,
    conflicts: result.conflicts,
    pending
  }
}
