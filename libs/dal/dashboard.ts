import 'server-only'
import { weatherConfig } from '@/libs/weather/config'
import { weatherAccount } from '@/libs/weather/preferences'

import { cache } from 'react'
import { env } from '@/env.mjs'
import { PasteType } from '@/enums/paste'
import { Prisma } from '@/generated/prisma/client'
import { publicName } from '@/libs/comments/shared'
import client, { pasteTable } from '@/libs/prisma/client'
import {
  visibleCommentWhere,
  visiblePasteWhere
} from '@/libs/prisma/visibility'
import { hasUserSetPassword } from '@/libs/services/users/user'
import { getCurrentActiveUser } from './auth'
import {
  getUnreadNotificationCount,
  listUserNotifications
} from './notifications'

export type RecentPaste = {
  id: string
  title: string
  syntax: string
  type: PasteType
  version: number
  created: number
  expires: number | null
  files: number
}

type Summary = {
  simple: number
  gists: number
  soon: number
  languages: { lang: string; count: number }[]
  recent: RecentPaste[]
}
export const pageSize = 5

// All counts use the same snapshot. Only fetch titles for the displayed page.
async function getSummary(userId: string, now: Date, duePage: number) {
  const end = new Date(+now + 7 * 86400000)
  const due = Prisma.sql`expired_at <= (${end.toISOString()}::timestamptz AT TIME ZONE 'UTC')`
  const order = duePage
    ? Prisma.sql`s.expired_at, s.id`
    : Prisma.sql`s.created_at DESC, s.id DESC`
  const [summary] = await client.$queryRaw<Summary[]>`
    WITH mine AS MATERIALIZED (
      SELECT id, type, created_at, expired_at,
             coalesce(language_stats, jsonb_build_object(syntax, 1)) AS stats
      FROM ${pasteTable()} WHERE user_id = ${userId} AND deleted_at IS NULL
        AND (expired_at IS NULL OR expired_at > (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC'))
    ), languages AS (
      SELECT lang, sum(n::int)::int AS count
      FROM mine CROSS JOIN LATERAL jsonb_each_text(stats) AS f(lang,n)
      GROUP BY lang
    ), selected AS (
      SELECT id, created_at, expired_at,
             (SELECT sum(value::int) FROM jsonb_each_text(stats)) AS files
      FROM mine s ${duePage ? Prisma.sql`WHERE ${due}` : Prisma.empty}
      ORDER BY ${order} LIMIT ${pageSize} OFFSET ${Math.max(0, duePage - 1) * pageSize}
    )
    SELECT count(*) FILTER (WHERE type=${PasteType.Normal})::int AS simple,
           count(*) FILTER (WHERE type=${PasteType.Gist})::int AS gists,
           count(*) FILTER (WHERE ${due})::int AS soon,
           coalesce((SELECT jsonb_agg(l ORDER BY count DESC,lang) FROM languages l), '[]') AS languages,
           coalesce((SELECT jsonb_agg(jsonb_build_object(
             'id', p.id, 'title', left(p.title, 120), 'syntax', p.syntax,
             'type', p.type, 'version', p.current_version, 'files', s.files,
             'created', extract(epoch FROM p.created_at) * 1000,
             'expires', extract(epoch FROM p.expired_at) * 1000
           ) ORDER BY ${order})
           FROM selected s JOIN ${pasteTable()} p ON p.id=s.id), '[]') AS recent
    FROM mine`
  return { ...summary, until: +end }
}

async function getCredentials(id: string) {
  const user = await client.user.findUniqueOrThrow({
    where: { id },
    select: {
      extraFields: true,
      accounts: { select: { providerId: true } },
      _count: { select: { passkeys: true } }
    }
  })
  const providers = user.accounts.map((a) => a.providerId)
  const oauth = providers.filter((p) => p !== 'credential')
  const password =
    providers.includes('credential') && hasUserSetPassword(user.extraFields)
  const passkeys = user._count.passkeys
  return {
    ...(weatherConfig()
      ? { weather: weatherAccount(id, user.extraFields) }
      : {}),
    passkeys,
    oauth,
    password,
    total: passkeys + oauth.length + Number(password)
  }
}

const context = cache(async () => {
  const user = await getCurrentActiveUser()
  if (!user) return null
  const now = new Date()
  const builtin = env.COMMENTS_PROVIDER === 'builtin'
  const openThreads = {
    paste: { userId: user.id, ...visiblePasteWhere(now) },
    ...visibleCommentWhere(),
    parentId: null,
    lineStart: { gt: 0 },
    resolvedAt: null
  }
  return { user, now, builtin, openThreads }
})

export const getDashboard = cache(async (duePage = 0) => {
  const viewer = await context()
  if (!viewer) return null
  const { user, now, builtin, openThreads } = viewer
  const [summary, credentials, unread, pending] = await Promise.all([
    getSummary(user.id, now, duePage),
    getCredentials(user.id),
    getUnreadNotificationCount(user.id),
    builtin ? client.comment.count({ where: openThreads }) : null
  ])
  return {
    ...summary,
    credentials,
    unread,
    pending,
    name: user.name,
    now: +now
  }
})

export type ActivityFilter = 'all' | 'unread' | 'open'

export const getActivity = cache(async (filter: ActivityFilter) => {
  const viewer = await context()
  if (!viewer) return null
  const { user, builtin, openThreads, now } = viewer
  if (filter === 'open' && builtin) {
    const threads = await client.comment.findMany({
      where: openThreads,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 4,
      select: {
        id: true,
        createdAt: true,
        pasteId: true,
        targetFilename: true,
        lineStart: true,
        lineEnd: true,
        content: true,
        user: { select: { id: true, name: true, avatar: true } },
        paste: { select: { title: true } }
      }
    })
    return {
      now: +now,
      builtin,
      items: threads.map((c) => ({
        commentId: String(c.id),
        pasteId: c.pasteId,
        title: c.paste.title,
        name: publicName(c.user),
        avatar: c.user.avatar,
        targetFilename: c.targetFilename,
        comment: { lineStart: c.lineStart, lineEnd: c.lineEnd },
        excerpt: c.content.slice(0, 120),
        createdAt: c.createdAt.toISOString(),
        unresolved: true,
        read: true,
        type: 'COMMENT_ON_PASTE' as const
      }))
    }
  }
  const inbox = await listUserNotifications(
    user.id,
    filter === 'unread' ? 'unread' : 'all',
    1,
    4
  )
  return { now: +now, builtin, items: inbox.items }
})
