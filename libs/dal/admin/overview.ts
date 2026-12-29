import 'server-only'
import { Role } from '@/enums/user'
import { PasteType } from '@/enums/paste'
import client, { appTable } from '@/libs/prisma/client'
import { requireConsoleAdmin } from './console'

// Until scheduled snapshots are available, bound work by the recent indexes.
// At the cap display lower bounds, never extrapolated site-wide counts.
const cap = 10000
const day = 86400000
const offset = 8 * 3600000

async function trend(table: 'comments' | 'pastes', start: Date, now: Date) {
  const rows = await client.$queryRaw<{ bucket: number; total: number }[]>`
 SELECT floor(extract(epoch from (created_at - ${start}::timestamp)) / 86400)::int AS bucket, count(*)::int AS total
 FROM (SELECT created_at FROM ${appTable(table)}
 WHERE created_at >= ${start} AND created_at <= ${now} ORDER BY created_at DESC,id DESC LIMIT ${cap}) recent
 GROUP BY 1`
  return Array.from(
    { length: 7 },
    (_, i) => rows.find((row) => row.bucket === i)?.total ?? 0
  )
}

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
  'cleanup.success',
  'cleanup.failed'
] as const

export async function getAdminOverview() {
  await requireConsoleAdmin()
  const now = new Date()
  const start = new Date(
    Math.floor((+now + offset) / day) * day - offset - 6 * day
  )
  const [[users], [pastes], created, comments, recent] = await Promise.all([
    client.$queryRaw<
      { sample: number; total: number; suspended: number; admins: number }[]
    >`
 SELECT count(*)::int AS sample,
 count(*) FILTER (WHERE deleted_at IS NULL)::int AS total,
 count(*) FILTER (WHERE deleted_at IS NULL AND is_suspend)::int AS suspended,
 count(*) FILTER (WHERE deleted_at IS NULL AND NOT is_suspend AND role=${Role.Admin})::int AS admins
 FROM (SELECT role,deleted_at,is_suspend FROM ${appTable('users')} ORDER BY created_at DESC,id DESC LIMIT ${cap}) recent`,
    client.$queryRaw<
      {
        sample: number
        snippets: number
        gists: number
        expired: number
        soon: number
      }[]
    >`
 SELECT count(*)::int AS sample,
 count(*) FILTER (WHERE visible AND type=${PasteType.Normal})::int AS snippets,
 count(*) FILTER (WHERE visible AND type=${PasteType.Gist})::int AS gists,
 count(*) FILTER (WHERE expired_at<=${now})::int AS expired,
 count(*) FILTER (WHERE visible AND expired_at<=${new Date(+now + day)})::int AS soon
 FROM (SELECT type,expired_at,deleted_at IS NULL AND (expired_at IS NULL OR expired_at>${now}) AS visible
 FROM ${appTable('pastes')} ORDER BY created_at DESC,id DESC LIMIT ${cap}) recent`,
    trend('pastes', start, now),
    trend('comments', start, now),
    client.adminAuditLog.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 5,
      select: { id: true, action: true, createdAt: true }
    })
  ])
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
  return {
    asOf: now,
    users,
    pastes,
    cap,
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
