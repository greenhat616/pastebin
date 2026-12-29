import 'server-only'
import client from '@/libs/prisma/client'
import {
  cap,
  day,
  liveSample,
  snapshotKey,
  snapshotSchema
} from '@/libs/services/tasks/snapshot'
import { requireConsoleAdmin } from './console'
const actions = [
  'user.role',
  'user.suspend',
  'paste.remove',
  'paste.restore',
  'comment.hide',
  'comment.unhide',
  'comment.delete',
  'announcement.save',
  'announcement.publish',
  'announcement.stop',
  'announcement.delete',
  'cleanup.finish',
  'cleanup.busy',
  'cleanup.partial',
  'paste.batchRemove',
  'paste.batchRestore',
  'cleanup.failed'
] as const

export async function getAdminOverview() {
  await requireConsoleAdmin()
  const [row, recent] = await Promise.all([
    client.adminAuditLog.findFirst({
      where: { ...snapshotKey, createdAt: { gte: new Date(Date.now() - day) } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { afterState: true }
    }),
    client.adminAuditLog.findMany({
      where: { action: { in: [...actions] } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 5,
      select: { id: true, action: true, createdAt: true }
    })
  ])
  const snapshot = snapshotSchema.safeParse(row?.afterState)
  const data = snapshot.success ? snapshot.data : await liveSample()
  const { users, pastes, created, comments } = data
  const now = new Date(data.asOf)
  const start = new Date(data.start)
  const scheduled = snapshot.success
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
  return {
    asOf: now,
    users,
    pastes,
    cap,
    scheduled,
    created: sum(created),
    comments: sum(comments),
    trend: created.map((value, i) => ({
      date: new Date(+start + i * day),
      pastes: value,
      comments: comments[i]
    })),
    recent: recent.map((row) => ({
      ...row,
      action:
        actions.find((action) => action === row.action)?.replace('.', '_') ??
        'other'
    }))
  }
}
