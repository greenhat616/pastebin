import 'server-only'
import { randomUUID } from 'node:crypto'
import type { Prisma } from '@/generated/prisma/client'
import { ActionError } from '@/libs/action-error'
import { requireWrites } from '@/libs/dal/admin/console'
import type { WriterSession } from '@/libs/dal/write-session'
import client, { pasteTable } from '@/libs/prisma/client'
import { lockAdmin, lockRequest } from '../admin/locks'
import { completeRefresh, enqueueRefresh, type Identity } from './refresh'
import { taskKey, readCleanup, empty, type Result } from './status'

type Manual = { session: WriterSession; requestId: string; reason: string }
async function registerManual(
  identity: Identity,
  cutoff: Date,
  manual: Manual
) {
  return client.$transaction(async (tx) => {
    await lockAdmin(tx, manual.session)
    await lockRequest(tx, identity.requestId)
    const previous = await tx.adminAuditLog.findFirst({
      where: identity,
      select: { id: true }
    })
    if (previous) {
      const prior = await tx.adminAuditLog.findFirst({
        where: { ...identity, ...taskKey },
        orderBy: { id: 'desc' },
        select: {
          action: true,
          createdAt: true,
          afterState: true,
          reason: true
        }
      })
      if (!prior || prior.reason !== manual.reason)
        throw new ActionError('CONFLICT', 'admin.edit.stale')
      return readCleanup(prior)
    }
    // Serialize the check and reservation across instances, per administrator.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(1346720598,hashtext(${identity.actorId}))`
    if (
      await tx.adminAuditLog.findFirst({
        where: {
          ...taskKey,
          actorKind: 'admin',
          actorId: identity.actorId,
          action: 'cleanup.start',
          createdAt: { gte: new Date(Date.now() - 60000) }
        },
        select: { id: true }
      })
    )
      throw new ActionError('CONFLICT', 'admin.ops.limited')
    await tx.adminAuditLog.create({
      data: {
        ...identity,
        ...taskKey,
        action: 'cleanup.start',
        reason: manual.reason,
        afterState: { cutoff: cutoff.toISOString() }
      },
      select: { id: true }
    })
    return null
  })
}

async function batch(
  tx: Prisma.TransactionClient,
  identity: Identity,
  cutoff: Date,
  index: number,
  manual?: Manual
) {
  await tx.$executeRaw`SET LOCAL statement_timeout = '2500ms'`
  if (manual) await lockAdmin(tx, manual.session)
  const [lock] = await tx.$queryRaw<
    { acquired: boolean }[]
  >`SELECT pg_try_advisory_xact_lock(1346720596,2) AS acquired`
  if (!lock.acquired) return null
  // Bound cleanup even when there are no expired pastes.
  const challenges = await tx.captchaChallenge.deleteMany({
    where: { expiresAt: { lte: cutoff } },
    limit: 1000
  })
  const buckets = await tx.actionRateBucket.deleteMany({
    where: { expiresAt: { lte: cutoff } },
    limit: 1000
  })
  // The FK cascades remove revisions, comments and notifications atomically.
  // Recheck expiration in DELETE, even though candidate rows are locked.
  const rows = await tx.$queryRaw<{ id: string }[]>`
 WITH candidates AS (
 SELECT id FROM ${pasteTable()} WHERE expired_at <= ${cutoff}
 ORDER BY expired_at,id LIMIT 100 FOR UPDATE SKIP LOCKED
 )
 DELETE FROM ${pasteTable()} p USING candidates c
 WHERE p.id=c.id AND p.expired_at<=${cutoff} RETURNING p.id`
  const ids = rows.map((r) => r.id)
  const more =
    buckets.count === 1000 ||
    challenges.count === 1000 ||
    !!(await tx.paste.findFirst({
      where: { expiredAt: { lte: cutoff } },
      select: { id: true }
    }))
  if (!ids.length)
    return {
      count: 0,
      more,
      job: null,
      auxiliary: buckets.count + challenges.count
    }
  if (manual) {
    await tx.adminAuditLog.createMany({
      data: ids.map((targetId) => ({
        ...identity,
        action: 'cleanup.delete',
        targetType: 'paste',
        targetId,
        reason: 'expired',
        afterState: { batch: index }
      }))
    })
  } else {
    // Keep deletion evidence atomic with the batch, even if the worker stops.
    await tx.adminAuditLog.create({
      data: {
        ...identity,
        action: 'cleanup.batch',
        targetType: 'cleanupBatch',
        targetId: String(index),
        reason: 'expired',
        afterState: { pasteIds: ids }
      },
      select: { id: true }
    })
  }
  const job = await enqueueRefresh(
    tx,
    identity,
    { area: 'cleanup', pasteIds: ids },
    index
  )
  return {
    count: ids.length,
    more,
    job,
    auxiliary: buckets.count + challenges.count
  }
}

// Only the authenticated task route and admin action construct these inputs.
// Limits are server-owned. No client-provided timestamp or arbitrary ID list.
export async function cleanupExpired(manual?: Manual, budgetMs = 8000) {
  if (manual) requireWrites('system')
  const cutoff = new Date()
  const identity: Identity = manual
    ? {
        actorKind: 'admin',
        actorId: manual.session.user.id,
        requestId: manual.requestId
      }
    : { actorKind: 'cron', actorId: 'expiry', requestId: randomUUID() }
  if (manual) {
    const existing = await registerManual(identity, cutoff, manual)
    if (existing) return existing
  }
  let auxiliary = 0
  const result: Result = { ...empty, status: 'partial', code: 'LIMIT' }
  try {
    for (let i = 1; i <= (manual ? 3 : 10); i++) {
      if (Date.now() - +cutoff >= budgetMs) {
        result.code = 'TIMEOUT'
        break
      }
      const part = await client.$transaction(
        (tx) => batch(tx, identity, cutoff, i, manual),
        { maxWait: 1500, timeout: 3500 }
      )
      if (!part) {
        result.status = result.deleted ? 'partial' : 'busy'
        result.code = 'BUSY'
        break
      }
      auxiliary += part.auxiliary
      if (part.job) {
        result.deleted += part.count
        result.batches++
        const { pending } = await completeRefresh(part.job)
        result.pending ||= pending
      }
      if (!part.more) {
        result.status = 'finish'
        result.code = null
        break
      }
      if (!part.count && !part.auxiliary) {
        result.code = 'LOCKED'
        break
      }
    }
  } catch (error) {
    result.status = result.deleted ? 'partial' : 'failed'
    result.code =
      error instanceof ActionError
        ? 'AUTH'
        : error instanceof Error &&
            'code' in error &&
            ['P2028', 'P2024'].includes(String(error.code))
          ? 'TIMEOUT'
          : 'DB'
  }
  // Never suppress manual reservations/results, failures or interrupted runs.
  if (!manual && result.status === 'finish' && !result.deleted && !auxiliary)
    return result
  await client.adminAuditLog.create({
    data: {
      ...identity,
      ...taskKey,
      action: 'cleanup.' + result.status,
      reason: manual?.reason ?? 'scheduled',
      afterState: { ...result, auxiliary }
    },
    select: { id: true }
  })
  return result
}
