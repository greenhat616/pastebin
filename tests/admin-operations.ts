import { randomUUID } from 'node:crypto'
import { revalidateTag } from 'next/cache'
import { expect, vi } from 'vitest'
import {
  batchPastesAction,
  runCleanupAction,
  retryCacheAction
} from '@/actions/admin/operations'
import { cleanupExpired } from '@/libs/services/tasks/cleanup-expired'
import { recordSnapshot } from '@/libs/services/tasks/snapshot'
import { getAdminOverview } from '@/libs/dal/admin/overview'
import { getSystemStatus } from '@/libs/dal/admin/tasks'
import { pendingRefreshes, retryRefreshes } from '@/libs/services/tasks/refresh'
import db from '@/libs/prisma/client'

type Run = <T>(fn: () => Promise<T>) => Promise<T>

// Called inside the disposable PostgreSQL suite, with real signed sessions.
export async function checkOperations(admin: Run, member: Run, userId: string) {
  expect(await db.paste.count()).toBe(0)
  const before = await db.adminAuditLog.aggregate({ _max: { id: true } })
  const reason = randomUUID()
  const base = { poster: reason, userId, content: [] }
  const ids = [reason + '1', reason + '2']
  const targets = async () =>
    (
      await db.paste.findMany({
        where: { id: { in: ids } },
        orderBy: { id: 'asc' }
      })
    ).map((r) => ({
      id: r.id,
      expectedUpdatedAt: r.updatedAt.toISOString(),
      expectedVersion: r.currentVersion
    }))
  const expiredAt = new Date(Date.now() - 60000)
  const future = new Date(Date.now() + 3600000)
  try {
    await db.paste.createMany({
      data: ids.map((id) => ({ ...base, id, expiredAt: future }))
    })
    const items = await targets()
    const command = {
      items,
      requestId: randomUUID(),
      operation: 'remove' as const,
      reason
    }
    const batch = (args: Parameters<typeof batchPastesAction>[0]) =>
      admin(() => batchPastesAction(args))
    expect(
      (await member(() => batchPastesAction(command))).serverError?.code
    ).toBe('FORBIDDEN')
    const invalid = [items[0], { ...items[1], expectedVersion: 2 }]
    expect(
      (await batch({ ...command, items: invalid })).data?.conflicts
    ).toEqual([items[1].id])
    expect(await db.paste.count({ where: { deletedAt: null } })).toBe(2)
    expect(
      await db.adminAuditLog.count({ where: { requestId: command.requestId } })
    ).toBe(0)
    const results = await Promise.all([
      batch(command),
      batch({ ...command, items: [...items].reverse() })
    ])
    for (const result of results) expect(result.data?.ids).toEqual(ids)
    expect(
      (await batch({ ...command, reason: 'different' })).serverError?.code
    ).toBe('CONFLICT')
    expect(
      (await batch({ ...command, items: items.slice(1) })).serverError?.code
    ).toBe('CONFLICT')
    expect(
      await db.adminAuditLog.count({
        where: { requestId: command.requestId, action: 'paste.batchRemove' }
      })
    ).toBe(2)
    const requestId = randomUUID()
    vi.mocked(revalidateTag).mockImplementationOnce(() => {
      throw new Error('refresh failure')
    })
    const restore = {
      ...command,
      operation: 'restore' as const,
      items: await targets(),
      requestId
    }
    expect((await batch(restore)).data?.pending).toBe(true)
    const live = await targets()
    expect(await pendingRefreshes(requestId)).toHaveLength(1)
    expect((await admin(() => retryCacheAction({ requestId }))).data).toEqual({
      retried: 1,
      pending: 0
    })
    expect(await pendingRefreshes(requestId)).toHaveLength(0)
    const overdue = randomUUID()
    await db.adminAuditLog.create({
      data: {
        action: 'cache.pending',
        actorKind: 'cron',
        actorId: 'expiry',
        requestId: overdue,
        targetType: 'cache',
        targetId: 'cleanup-1',
        reason: 'refresh',
        afterState: { area: 'cleanup', pasteIds: ids },
        createdAt: new Date(Date.now() - 8 * 86400000)
      }
    })
    expect((await admin(getSystemStatus)).requests).toContainEqual({
      requestId: overdue,
      overdue: true
    })
    await retryRefreshes()
    expect(await pendingRefreshes(overdue)).toHaveLength(1)
    expect(
      (await admin(() => retryCacheAction({ requestId: overdue }))).data
    ).toEqual({ retried: 1, pending: 0 })
    expect(await targets()).toEqual(live)
    expect((await batch(restore)).data?.ids).toEqual(ids)
    expect(
      await db.adminAuditLog.count({
        where: { requestId, action: 'cache.done' }
      })
    ).toBe(1)
    await db.paste.createMany({
      data: Array.from({ length: 405 }, (_, n) => ({
        ...base,
        id: reason + '-expired-' + n,
        expiredAt,
        deletedAt: n % 2 ? expiredAt : null
      }))
    })
    const locked = reason + '-expired-0'
    await db.comment.create({
      data: { pasteId: locked, userId, content: 'expiry cascade' }
    })
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(1346720596,2)`
      expect(await cleanupExpired()).toMatchObject({
        status: 'busy',
        deleted: 0
      })
    })
    expect(await cleanupExpired(undefined, 0)).toMatchObject({
      status: 'partial',
      code: 'TIMEOUT',
      deleted: 0
    })
    const manual = { requestId: randomUUID(), reason, confirmed: true as const }
    expect(
      (await member(() => runCleanupAction(manual))).serverError?.code
    ).toBe('FORBIDDEN')
    const run = () => admin(() => runCleanupAction(manual))
    await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM pastes WHERE id=${locked} FOR UPDATE`
        const [scheduled, interactive] = await Promise.all([
          cleanupExpired(),
          run()
        ])
        expect(interactive.data).toBeTruthy()
        expect(interactive.data!.deleted).toBeLessThanOrEqual(300)
        expect(
          scheduled.deleted + interactive.data!.deleted
        ).toBeLessThanOrEqual(404)
        expect((await run()).data).toEqual(interactive.data)
        expect(
          (
            await admin(() =>
              runCleanupAction({ ...manual, requestId: randomUUID() })
            )
          ).serverError?.code
        ).toBe('CONFLICT')
        expect(await cleanupExpired()).toMatchObject({
          status: 'partial',
          code: 'LOCKED'
        })
        expect(await db.paste.count()).toBe(3)
      },
      { timeout: 15000 }
    )
    vi.mocked(revalidateTag).mockImplementationOnce(() => {
      throw new Error('refresh failure')
    })
    expect(await cleanupExpired()).toMatchObject({
      status: 'finish',
      deleted: 1,
      pending: true
    })
    expect((await retryRefreshes()).retried).toBeGreaterThan(0)
    expect(await db.comment.count({ where: { pasteId: locked } })).toBe(0)
    const events = await db.adminAuditLog.findMany({
      where: { action: 'cleanup.delete', targetId: { startsWith: reason } },
      select: { requestId: true, targetId: true, afterState: true }
    })
    expect(events).toHaveLength(405)
    expect(new Set(events.map((e) => e.targetId)).size).toBe(405)
    const groups = new Map<string, number>()
    for (const event of events) {
      const key = event.requestId + JSON.stringify(event.afterState)
      groups.set(key, (groups.get(key) ?? 0) + 1)
    }
    expect(Math.max(...groups.values())).toBe(100)
    expect(await targets()).toEqual(live)
    expect((await admin(getSystemStatus)).cleanup).toMatchObject({
      status: 'finish',
      deleted: 1
    })
    await recordSnapshot()
    const overview = await admin(getAdminOverview)
    expect(overview.scheduled).toBe(true)
    expect(overview.pastes).toMatchObject({ expired: 0, snippets: 2, soon: 2 })
  } finally {
    await db.paste.deleteMany({ where: { poster: reason } })
    await db.adminAuditLog.deleteMany({
      where: { id: { gt: before._max.id ?? BigInt(0) } }
    })
  }
}
