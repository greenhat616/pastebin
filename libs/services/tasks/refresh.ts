import 'server-only'
import { Prisma } from '@/generated/prisma/client'
import { invalidatePasteCommentsCache } from '@/libs/comments/cache'
import { invalidatePasteCache } from '@/libs/paste-cache'
import client, { appTable } from '@/libs/prisma/client'
import { clearLocalSiteSettingsCache, SETTINGS_TAG } from '@/libs/dal/settings'
import { revalidatePath, revalidateTag } from 'next/cache'
import { z } from 'zod'

const planSchema = z.object({
  area: z.enum([
    'users',
    'pastes',
    'comments',
    'announcements',
    'cleanup',
    'settings'
  ]),
  pasteIds: z.array(z.string().min(1).max(128)).max(100)
})
type Plan = z.infer<typeof planSchema>
export type Identity = { actorId: string; actorKind: string; requestId: string }
type Job = Identity & { targetId: string; afterState: unknown; createdAt: Date }

// The intent and the business mutation commit together. Each cleanup batch
// has a separate key so that a later batch can never be marked done early.
export async function enqueueRefresh(
  tx: Prisma.TransactionClient,
  identity: Identity,
  plan: Plan,
  batch = 0
) {
  return tx.adminAuditLog.create({
    data: {
      actorKind: identity.actorKind,
      actorId: identity.actorId,
      requestId: identity.requestId,
      action: 'cache.pending',
      targetType: 'cache',
      targetId: plan.area + '-' + batch,
      reason: 'refresh',
      afterState: plan
    },
    select: {
      actorKind: true,
      actorId: true,
      requestId: true,
      targetId: true,
      afterState: true,
      createdAt: true
    }
  })
}

export function refresh(area: Plan['area'], ids: string | string[] = []) {
  const paths = new Set([
    '/admin',
    '/admin/' + (area === 'cleanup' || area === 'settings' ? 'system' : area)
  ])
  const operations: Array<() => void> = []
  if (area === 'settings') {
    clearLocalSiteSettingsCache()
    operations.push(() => revalidateTag(SETTINGS_TAG, { expire: 0 }))
    paths.add('/about')
  }
  for (const id of new Set(typeof ids === 'string' ? [ids] : ids)) {
    operations.push(() => invalidatePasteCommentsCache(id))
    paths.add('/v/' + id)
    paths.add('/dashboard/notifications')
    if (area !== 'comments') {
      operations.push(() => invalidatePasteCache(id))
      paths.add('/dashboard/snippets')
      paths.add('/admin/pastes')
    }
  }
  if (area === 'announcements' || area === 'users')
    operations.push(() => revalidatePath('/', 'layout'))
  for (const path of paths) operations.push(() => revalidatePath(path))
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

// Never turn a failed post-commit refresh into a failed business command.
export async function completeRefresh(job: Job) {
  try {
    const { area, pasteIds } = planSchema.parse(job.afterState)
    if (refresh(area, pasteIds).pending) return { pending: true }
    const { actorId, actorKind, requestId, targetId } = job
    await client.adminAuditLog.createMany({
      data: [
        {
          actorId,
          actorKind,
          requestId,
          action: 'cache.done',
          targetType: 'cache',
          targetId,
          reason: 'refresh'
        }
      ],
      skipDuplicates: true
    })
    return { pending: false }
  } catch {
    return { pending: true }
  }
}

// Anchor the scheduled sweep to a bounded window. An explicit request ID can
// repair an older command. No mutation code or browser-supplied paths run here.
const windowStart = Prisma.sql`(now() AT TIME ZONE 'UTC') - interval '7 days'`
function outstanding(scope: Prisma.Sql) {
  const audit = appTable('admin_audit_logs')
  return Prisma.sql`
 FROM ${audit} p
 WHERE p.action='cache.pending' AND p.target_type='cache'
 ${scope}
 AND NOT EXISTS (
 SELECT 1 FROM ${audit} d WHERE d.actor_kind=p.actor_kind AND d.actor_id=p.actor_id
 AND d.request_id=p.request_id AND d.action='cache.done' AND d.target_type='cache' AND d.target_id=p.target_id)
 ORDER BY p.created_at,p.id LIMIT 20`
}

// The status page also surfaces requests outside the scheduled window.
// Bound the historical anti-join and distinguish a timeout from an empty queue.
export async function listPendingRequests() {
  return client.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL statement_timeout = '1500ms'`
    return tx.$queryRaw<{ requestId: string; overdue: boolean }[]>`
      SELECT p.request_id AS "requestId", p.created_at < ${windowStart} AS overdue
      ${outstanding(Prisma.empty)}`
  })
}

export async function pendingRefreshes(requestId?: string) {
  const scope = requestId
    ? Prisma.sql`AND p.request_id=${requestId}`
    : Prisma.sql`AND p.created_at >= ${windowStart}`
  return client.$queryRaw<Job[]>`
 SELECT p.actor_id AS "actorId",p.actor_kind AS "actorKind",p.request_id AS "requestId",
        p.target_id AS "targetId",p.after_state AS "afterState",p.created_at AS "createdAt"
 ${outstanding(scope)}`
}
export async function retryRefreshes(requestId?: string) {
  const jobs = await pendingRefreshes(requestId)
  let pending = 0
  for (const job of jobs) if ((await completeRefresh(job)).pending) pending++
  return { retried: jobs.length, pending }
}
