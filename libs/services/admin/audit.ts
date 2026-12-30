import 'server-only'
import { Role } from '@/enums/user'
import { Prisma } from '@/generated/prisma/client'
import { ActionError } from '@/libs/action-error'
import { requireAdmin } from '@/libs/dal/admin/auth'
import { requireWrites } from '@/libs/dal/admin/console'
import { lockAdmin, lockRequest } from './locks'
import { enqueueRefresh, completeRefresh } from '../tasks/refresh'
import client, { appTable } from '@/libs/prisma/client'
import { z } from 'zod'

export const accessFields = {
  targetId: z.string().min(1).max(128),
  expectedRole: z.int(),
  expectedSuspended: z.boolean(),
  expectedUpdatedAt: z.iso.datetime(),
  requestId: z.uuid(),
  reason: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .regex(/^[^@\p{Cc}]+$/u)
}
const changeSchema = z.discriminatedUnion('action', [
  z.strictObject({
    ...accessFields,
    action: z.literal('user.role'),
    role: z.union([z.literal(Role.User), z.literal(Role.Admin)])
  }),
  z.strictObject({
    ...accessFields,
    action: z.literal('user.suspend'),
    isSuspend: z.boolean()
  })
])
type Change = z.infer<typeof changeSchema>
type Access = { role: number; isSuspend: boolean }

function conflict(): never {
  throw new ActionError('CONFLICT', 'errors.admin_conflict')
}

// All paths removing an active administrator must acquire this same mutex
// before reading the actor, target and remaining administrator count.
async function lockAdminChanges(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(1346720596, 1)`
}

async function auditAccess(
  tx: Prisma.TransactionClient,
  actorId: string,
  command: Change,
  before: Access,
  after: Access
) {
  // Project explicitly: Prisma rows may also contain personal data.
  await tx.adminAuditLog.create({
    data: {
      actorKind: 'admin',
      actorId,
      requestId: command.requestId,
      action: command.action,
      targetType: 'user',
      targetId: command.targetId,
      reason: command.reason,
      beforeState: { role: before.role, isSuspend: before.isSuspend },
      afterState: { role: after.role, isSuspend: after.isSuspend }
    },
    select: { id: true }
  })
}

/** Internal service only. No client-writable identity or generic update payload. */
export async function changeUserAccess(input: Change) {
  const { session, user } = await requireAdmin()
  requireWrites('users')
  const parsed = changeSchema.safeParse(input)
  if (!parsed.success)
    throw new ActionError('VALIDATION_FAILED', 'errors.validation_failed')
  const command = parsed.data
  if (user.id === command.targetId)
    throw new ActionError('FORBIDDEN', 'errors.forbidden')

  const { after, job } = await client.$transaction(
    async (tx) => {
      await lockAdminChanges(tx)
      await tx.$queryRaw`SELECT id FROM ${appTable('users')}
      WHERE id IN (${user.id}, ${command.targetId}) ORDER BY id FOR UPDATE`
      await lockAdmin(tx, session, { updateUser: true, fresh: true })
      await lockRequest(tx, command.requestId)
      if (
        await tx.adminAuditLog.findFirst({
          where: {
            actorKind: 'admin',
            actorId: user.id,
            requestId: command.requestId,
            action: { not: command.action }
          },
          select: { id: true }
        })
      )
        conflict()

      const before = await tx.user.findUnique({
        where: { id: command.targetId, deletedAt: null },
        select: { role: true, isSuspend: true, updatedAt: true }
      })
      if (!before) throw new ActionError('NOT_FOUND', 'errors.not_found')
      if (
        before.updatedAt.getTime() !== Date.parse(command.expectedUpdatedAt) ||
        before.role !== command.expectedRole ||
        before.isSuspend !== command.expectedSuspended
      )
        conflict()
      const next =
        command.action === 'user.role'
          ? { role: command.role, isSuspend: before.isSuspend }
          : { role: before.role, isSuspend: command.isSuspend }
      if (next.role === before.role && next.isSuspend === before.isSuspend)
        conflict()
      if (
        command.action === 'user.role' &&
        next.role === Role.Admin &&
        before.isSuspend
      )
        conflict()
      if (before.role === Role.Admin && !before.isSuspend) {
        const otherAdmin = await tx.user.findFirst({
          where: {
            id: { not: command.targetId },
            role: Role.Admin,
            isSuspend: false,
            deletedAt: null
          },
          select: { id: true }
        })
        if (!otherAdmin) conflict()
      }
      const after = await tx.user.update({
        where: { id: command.targetId },
        data: {
          ...next,
          updatedAt: new Date(Math.max(Date.now(), +before.updatedAt + 1))
        },
        select: { id: true, role: true, isSuspend: true, updatedAt: true }
      })
      await tx.session.deleteMany({ where: { userId: command.targetId } })
      await auditAccess(tx, user.id, command, before, after)
      const job = await enqueueRefresh(
        tx,
        { actorKind: 'admin', actorId: user.id, requestId: command.requestId },
        { area: 'users', pasteIds: [] }
      )
      return { after, job }
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
  )
  return { ...after, ...(await completeRefresh(job)) }
}
