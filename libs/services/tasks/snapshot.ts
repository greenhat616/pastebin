import 'server-only'
import { randomUUID } from 'node:crypto'
import type { Prisma } from '@/generated/prisma/client'
import { Role } from '@/enums/user'
import { PasteType } from '@/enums/paste'
import client, { appTable } from '@/libs/prisma/client'
import { z } from 'zod'

export const cap = 10000
export const day = 86400000
const offset = 8 * 3600000
const count = z.int().nonnegative()
const week = z.array(count).length(7)
export const snapshotSchema = z.object({
  asOf: z.iso.datetime(),
  start: z.iso.datetime(),
  users: z.object({
    sample: count,
    total: count,
    suspended: count,
    admins: count
  }),
  pastes: z.object({
    sample: count,
    snippets: count,
    gists: count,
    expired: count,
    soon: count
  }),
  created: week,
  comments: week
})
export const snapshotKey = {
  targetType: 'metric',
  targetId: 'overview',
  action: 'overview.snapshot'
}
async function trend(
  tx: Prisma.TransactionClient,
  limit: number | null,
  table: 'comments' | 'pastes',
  start: Date,
  now: Date
) {
  const rows = await tx.$queryRaw<{ bucket: number; total: number }[]>`
 SELECT floor(extract(epoch from (created_at - ${start}::timestamp)) / 86400)::int AS bucket, count(*)::int AS total
 FROM (SELECT created_at FROM ${appTable(table)}
 WHERE created_at >= ${start} AND created_at <= ${now} ORDER BY created_at DESC,id DESC LIMIT ${limit}) recent
 GROUP BY 1`
  return Array.from(
    { length: 7 },
    (_, i) => rows.find((row) => row.bucket === i)?.total ?? 0
  )
}

async function counts(
  tx: Prisma.TransactionClient,
  now: Date,
  limit: number | null
) {
  const start = new Date(
    Math.floor((+now + offset) / day) * day - offset - 6 * day
  )
  const [[users], [pastes], created, comments] = await Promise.all([
    tx.$queryRaw<
      { sample: number; total: number; suspended: number; admins: number }[]
    >`
 SELECT count(*)::int AS sample,
 count(*) FILTER (WHERE deleted_at IS NULL)::int AS total,
 count(*) FILTER (WHERE deleted_at IS NULL AND is_suspend)::int AS suspended,
 count(*) FILTER (WHERE deleted_at IS NULL AND NOT is_suspend AND role=${Role.Admin})::int AS admins
 FROM (SELECT role,deleted_at,is_suspend FROM ${appTable('users')} ORDER BY created_at DESC,id DESC LIMIT ${limit}) recent`,
    tx.$queryRaw<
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
 FROM ${appTable('pastes')} ORDER BY created_at DESC,id DESC LIMIT ${limit}) recent`,
    trend(tx, limit, 'pastes', start, now),
    trend(tx, limit, 'comments', start, now)
  ])
  return snapshotSchema.parse({
    asOf: now.toISOString(),
    start: start.toISOString(),
    users,
    pastes,
    created,
    comments
  })
}

export function liveSample() {
  return counts(client, new Date(), cap)
}

// Only the scheduled task may request uncapped counts. Bound each statement
// and the whole snapshot, and use the same database snapshot throughout.
export function recordSnapshot() {
  return client.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET LOCAL statement_timeout = '2500ms'`
      const [lock] = await tx.$queryRaw<
        { ok: boolean }[]
      >`SELECT pg_try_advisory_xact_lock(1346720596,3) AS ok`
      if (!lock.ok) return
      const snapshot = await counts(tx, new Date(), null)
      await tx.adminAuditLog.create({
        data: {
          ...snapshotKey,
          actorKind: 'cron',
          actorId: 'metrics',
          requestId: randomUUID(),
          reason: 'scheduled',
          afterState: snapshot
        },
        select: { id: true }
      })
    },
    { isolationLevel: 'RepeatableRead', timeout: 5000 }
  )
}
