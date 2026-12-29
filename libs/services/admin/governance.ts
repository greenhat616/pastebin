import 'server-only'
import { Role } from '@/enums/user'
import type { Prisma } from '@/generated/prisma/client'
import { ActionError } from '@/libs/action-error'
import { requireAdmin } from '@/libs/dal/admin/auth'
import { requireWrites, type Area } from '@/libs/dal/admin/console'
import { SESSION_FRESH_AGE_MS } from '@/libs/dal/auth'
import { lockActiveWriter } from '@/libs/dal/write-session'
import client from '@/libs/prisma/client'
import { invalidatePasteCache } from '@/libs/paste-cache'
import { invalidatePasteCommentsCache } from '@/libs/comments/cache'
import { revalidatePath } from 'next/cache'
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

// Refresh only after COMMIT. Reporting a refresh failure as a failed write
// would invite a second submission of an already committed command.
export function refresh(area: Area, pasteId?: string) {
  const operations: Array<() => void> = [
    () => revalidatePath('/admin'),
    () => revalidatePath('/admin/' + area)
  ]
  if (pasteId) {
    operations.push(
      () => invalidatePasteCommentsCache(pasteId),
      () => revalidatePath('/v/' + pasteId),
      () => revalidatePath('/dashboard/notifications')
    )
    if (area === 'pastes')
      operations.push(
        () => invalidatePasteCache(pasteId),
        () => revalidatePath('/dashboard/snippets')
      )
  }
  if (area === 'announcements' || area === 'users')
    operations.push(() => revalidatePath('/', 'layout'))
  let pending = false
  for (const op of operations) {
    try {
      op()
    } catch {
      pending = true
    }
  }
  return { pending }
}

export async function govern(
  area: 'pastes' | 'comments' | 'announcements',
  command: { reason: string; requestId: string },
  mutate: (tx: Prisma.TransactionClient) => Promise<Mutation>
) {
  const { session, user } = await requireAdmin({ fresh: true })
  requireWrites(area)
  const result = await client.$transaction(async (tx) => {
    const actor = await lockActiveWriter(tx, session)
    if (actor.role !== Role.Admin)
      throw new ActionError('FORBIDDEN', 'errors.forbidden')
    const age = Date.now() - actor.issued.getTime()
    if (age < 0 || age > SESSION_FRESH_AGE_MS)
      throw new ActionError('STEP_UP_REQUIRED', 'errors.step_up_required')
    // A create has no target ID yet. Serialize duplicate submissions before
    // allocating a new one, even when two instances handle the same request.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(1346720597,hashtext(${command.requestId}))`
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
    const event = await mutate(tx)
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
              : 'announcement',
        targetId: event.targetId,
        reason: command.reason,
        beforeState: event.before,
        afterState: event.after
      },
      select: { id: true }
    })
    return event
  })
  return { id: result.targetId, ...refresh(area, result.pasteId) }
}
