import 'server-only'
import { lockAdmin, lockRequest } from './locks'
import { completeRefresh, enqueueRefresh } from '../tasks/refresh'
export { refresh } from '../tasks/refresh'
import type { Prisma } from '@/generated/prisma/client'
import { ActionError } from '@/libs/action-error'
import { requireAdmin } from '@/libs/dal/admin/auth'
import { requireWrites } from '@/libs/dal/admin/console'
import client from '@/libs/prisma/client'
import { z } from 'zod'
import { accessFields } from './audit'

export const evidence = {
  requestId: accessFields.requestId,
  reason: accessFields.reason
}
export const versioned = {
  ...evidence,
  expectedUpdatedAt: accessFields.expectedUpdatedAt
}
export const targetSchema = z.strictObject({
  ...versioned,
  targetId: accessFields.targetId
})

export function stale(): never {
  throw new ActionError('CONFLICT', 'admin.edit.stale')
}

type State = Record<string, boolean | number | string | null>
type Mutation = {
  targetId: string
  action: string
  before: State
  after: State
  pasteId?: string
}

export async function govern(
  area: 'pastes' | 'comments' | 'announcements' | 'settings',
  command: { reason: string; requestId: string },
  mutate: (tx: Prisma.TransactionClient, actorId: string) => Promise<Mutation>
) {
  const { session, user } = await requireAdmin({ fresh: true })
  requireWrites(area === 'settings' ? 'system' : area)
  const result = await client.$transaction(async (tx) => {
    await lockAdmin(tx, session)
    await lockRequest(tx, command.requestId)
    if (
      await tx.adminAuditLog.findFirst({
        where: {
          actorKind: 'admin',
          actorId: user.id,
          requestId: command.requestId
        },
        select: { id: true }
      })
    )
      stale()
    const event = await mutate(tx, user.id)
    await tx.adminAuditLog.create({
      data: {
        requestId: command.requestId,
        actorKind: 'admin',
        actorId: user.id,
        action: event.action,
        targetType:
          area === 'pastes'
            ? 'paste'
            : area === 'comments'
              ? 'comment'
              : area === 'settings'
                ? 'site_settings'
                : 'announcement',
        targetId: event.targetId,
        reason: command.reason,
        beforeState: event.before,
        afterState: event.after
      },
      select: { id: true }
    })
    const job = await enqueueRefresh(
      tx,
      { actorKind: 'admin', actorId: user.id, requestId: command.requestId },
      { area, pasteIds: event.pasteId ? [event.pasteId] : [] }
    )
    return { targetId: event.targetId, job }
  })
  return { id: result.targetId, ...(await completeRefresh(result.job)) }
}
