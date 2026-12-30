import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { auth } from '@/libs/auth'
import db from '@/libs/prisma/client'
import { requireActiveSession, requireAdmin } from '@/libs/dal/admin/auth'
import { getCurrentActiveUser } from '@/libs/dal/auth'
import { getSafeUserProfileDTO, getUserPasskeys } from '@/libs/dal/user'
import { withActiveWriter } from '@/libs/dal/write-session'
import { lockAdmin } from '@/libs/services/admin/locks'
import { changeUserAccess } from '@/libs/services/admin/audit'
import * as governance from '@/actions/admin/governance'
import { checkDashboard } from './dashboard-postgres'
import { checkStorage } from './storage-postgres'
import { checkGovernance } from './admin-governance'
import { checkContentCaptcha } from './content-captcha-postgres'
import { checkAuthCaptcha } from './auth-captcha-postgres'
import { checkCaptcha } from './admin-captcha'
import { checkVerification } from './admin-verification'
import { checkMail } from './admin-mail'
import { checkOperations } from './admin-operations'
import {
  submitPasteNormalAction,
  createGistAction,
  commitPasteRevisionAction
} from '@/actions/paste'
import { createCommentAction } from '@/actions/comments'
import { getLiveAnnouncement } from '@/libs/dal/announcements'
import { listAdminUsers } from '@/libs/dal/admin/users'
import { listAdminComments } from '@/libs/dal/admin/comments'
import { listAdminPastes } from '@/libs/dal/admin/pastes'
import { listAdminAnnouncements } from '@/libs/dal/admin/announcements'
import { getPasteRevisions } from '@/libs/dal/paste'
import {
  getUnreadNotificationCount,
  listUserNotifications
} from '@/libs/dal/notifications'
import { visibleCommentWhere } from '@/libs/prisma/visibility'

const request = new AsyncLocalStorage<Headers>()
const expire = vi.fn()
vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({
  headers: async () => request.getStore() ?? new Headers(),
  cookies: async () => ({
    set: expire,
    get: (name: string) => {
      const part = request
        .getStore()
        ?.get('cookie')
        ?.split('; ')
        .find((pair) => pair.startsWith(name + '='))
      return part ? { value: part.slice(name.length + 1) } : undefined
    }
  })
}))
vi.mock('next/cache', () => ({
  io: vi.fn(),
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn()
}))
vi.mock('next-intl/server', () => ({
  getLocale: async () => 'en',
  getTranslations: async () => (key: string) => key
}))
vi.mock('@/env.mjs', () => ({
  env: {
    NODE_ENV: 'test',
    AUTH_GITHUB_ID: crypto.randomUUID(),
    AUTH_GITHUB_SECRET: crypto.randomUUID(),
    CAPTCHA_PROVIDER: 'turnstile',
    CAPTCHA_ALLOWED_HOSTS: 'example.org,app.example.org',
    TURNSTILE_SITE_KEY: crypto.randomUUID(),
    TURNSTILE_SECRET_KEY: crypto.randomUUID(),
    ADMIN_CONSOLE_ENABLED: 'true',
    ADMIN_WRITES_ENABLED: 'true',
    EMAIL_FROM: 'Pesto <robot@example.org>',
    RESEND_API_KEY: crypto.randomUUID(),
    COMMENTS_PROVIDER: 'builtin',
    WEATHER_ENABLED: 'true',
    QWEATHER_API_HOST: 'example.xy.qweatherapi.com',
    QWEATHER_API_KEY: crypto.randomUUID(),
    PG_URL: process.env.PG_URL,
    NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
    BETTER_AUTH_SECRET: crypto.randomUUID() + crypto.randomUUID(),
    NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR: 'https://example.com/{hash}'
  }
}))

const origin = 'http://localhost:3000'
const run = <T>(cookie: string, call: () => Promise<T>) =>
  request.run(new Headers({ cookie }), call)
const credentials = (email: string) => ({
  email,
  password: randomUUID(),
  name: 'Test user'
})

async function post(path: string, data: object, cookie = '') {
  return auth.handler(
    new Request(origin + '/api/auth/' + path, {
      method: 'POST',
      headers: { origin, cookie, 'content-type': 'application/json' },
      body: JSON.stringify(data)
    })
  )
}
async function login(path: string, data: object) {
  const res = await post(path, data)
  expect(res.status).toEqual(200)
  const cookie = res.headers
    .getSetCookie()
    .find((value) => value.startsWith('better-auth.session_token='))
    ?.split(';')[0]
  if (!cookie) throw new Error('No session issued')
  return cookie
}

it.skipIf(process.env.TEST_ADMIN_POSTGRES !== '1')(
  'serializes role changes and enforces suspensions with real Better Auth cookies and PostgreSQL',
  async () => {
    const url = new URL(process.env.PG_URL!)
    if (
      !['localhost', '127.0.0.1'].includes(url.hostname) ||
      !['/pesto_guards_test', '/pesto_full_test'].includes(url.pathname) ||
      url.search
    ) {
      throw new Error('Use a disposable local guards test database')
    }
    expect(await db.user.count()).toBe(0)
    const accounts = [0, 1, 2].map(() =>
      credentials(randomUUID() + '@example.com')
    )
    const emails = accounts.map((a) => a.email)
    const marker = randomUUID()
    const activeAdmins = { role: 100, isSuspend: false, deletedAt: null }
    try {
      const [a, b, c] = accounts
      const admin = await login('sign-up/email', a)
      const other = await login('sign-up/email', b)
      const member = await login('sign-up/email', c)
      await login('sign-in/email', c)
      const current = (cookie: string) => run(cookie, requireActiveSession)
      const alice = (await current(admin)).user.id
      const bob = (await current(other)).user.id
      const captured = await current(member)
      const userId = captured.user.id
      const sessions = () => db.session.count({ where: { userId } })
      expect(await sessions()).toBe(2)
      await expect(run(member, requireAdmin)).rejects.toMatchObject({
        code: 'FORBIDDEN'
      })
      expect(await run(member, () => getSafeUserProfileDTO(alice))).toBeNull()
      expect(await run(member, () => getUserPasskeys(alice))).toEqual([])
      await checkStorage(userId, (fn) => run(member, fn))
      await checkDashboard(
        userId,
        (fn) => run(member, fn),
        (fn) => run(other, fn)
      )
      const { session: writer } = await current(admin)
      const sessionId = writer.session.id
      await db.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL TIME ZONE 'Asia/Shanghai'`
        const fresh = () => lockAdmin(tx, writer, { fresh: true })
        // Session timestamps are UTC even on connections with a local time zone.
        await fresh()
        await tx.$executeRaw`UPDATE sessions SET created_at =
          (clock_timestamp() AT TIME ZONE 'UTC') + interval '10 seconds'
          WHERE id = ${sessionId}`
        await fresh()
        await tx.$executeRaw`UPDATE sessions SET created_at =
          (clock_timestamp() AT TIME ZONE 'UTC') + interval '1 hour'
          WHERE id = ${sessionId}`
        await expect(fresh()).rejects.toMatchObject({
          code: 'STEP_UP_REQUIRED'
        })
        await tx.$executeRaw`UPDATE sessions SET created_at =
          (clock_timestamp() AT TIME ZONE 'UTC') - interval '16 minutes'
          WHERE id = ${sessionId}`
        await expect(fresh()).rejects.toMatchObject({
          code: 'STEP_UP_REQUIRED'
        })
      })
      // Exercise the entire routine admin suite with an older active session.
      await checkOperations(
        (fn) => run(admin, fn),
        (fn) => run(member, fn),
        userId
      )
      await checkMail(
        (fn) => run(admin, fn),
        (fn) => run(member, fn),
        alice,
        post
      )
      await checkVerification(
        (fn) => run(admin, fn),
        (fn) => run(member, fn),
        alice,
        userId,
        post,
        member,
        admin
      )
      await checkCaptcha(
        (fn) => run(admin, fn),
        (fn) => run(member, fn)
      )
      await checkAuthCaptcha(
        (headers, fn) => request.run(headers, fn),
        member,
        c.email,
        expire
      )
      await checkContentCaptcha(run, admin, member, userId)
      await checkVisibility(alice, userId, marker)
      await run(admin, async () => {
        const users = await listAdminUsers({})
        for (const row of users.items) {
          expect(Object.keys(row).sort()).toEqual([
            'createdAt',
            'deletedAt',
            'id',
            'isSuspend',
            'role'
          ])
        }
        const deleted = await listAdminPastes({ filter: 'deleted' })
        expect(deleted.items[0].id).toBe(marker)
        expect(deleted.items[0]).not.toHaveProperty('content')
        const comments = await listAdminComments({})
        expect(comments.items).toHaveLength(2)
        for (const row of comments.items) {
          expect(row).not.toHaveProperty('content')
          expect(row).not.toHaveProperty('anchorSnippet')
        }
        // All four have the same timestamp. Removing the cursor row must
        // neither skip nor repeat the remaining announcements.
        const page = await listAdminAnnouncements({ limit: '2' })
        expect(page.items[0]).not.toHaveProperty('content')
        expect(page.nextCursor).toBeTruthy()
        await db.announcement.delete({ where: { id: page.items[1].id } })
        const next = await listAdminAnnouncements({
          limit: '2',
          cursor: page.nextCursor!
        })
        expect(next.items).toHaveLength(2)
        expect(next.items[0].id).toBeLessThan(page.items[1].id)
        expect(next.nextCursor).toBeNull()
      })
      const command = async (targetId: string) => {
        const row = await db.user.findUniqueOrThrow({ where: { id: targetId } })
        return {
          expectedUpdatedAt: row.updatedAt.toISOString(),
          expectedRole: row.role,
          expectedSuspended: row.isSuspend,
          targetId,
          reason: marker,
          requestId: randomUUID()
        }
      }
      const self = await command(alice)
      await expect(
        run(admin, () =>
          changeUserAccess({ ...self, action: 'user.suspend', isSuspend: true })
        )
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(
        run(admin, () =>
          changeUserAccess({ ...self, action: 'user.role', role: 1 })
        )
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })

      const suspensionInput = await command(userId)
      const suspension = {
        ...suspensionInput,
        action: 'user.suspend' as const,
        isSuspend: true
      }
      const write = {
        poster: 'Test',
        content: marker,
        expiration: -1,
        syntax: 'text',
        redirect: false
      }
      const gist = await run(member, () => createGistAction(write))
      const pasteId = gist?.data?.id
      if (!pasteId) throw new Error('Active account could not create a Gist')
      const comment = await run(member, () =>
        createCommentAction({
          pasteId,
          content: marker,
          clientMutationId: randomUUID()
        })
      )
      expect(comment?.data?.id).toBeTruthy()
      const revision = await run(member, () =>
        commitPasteRevisionAction({ ...write, pasteId, content: 'revision' })
      )
      expect(revision?.data?.version).toBe(2)
      await checkGovernance({
        admin: (fn) => run(admin, fn),
        owner: (fn) => run(member, fn),
        pasteId,
        userId,
        recipientId: alice,
        rootId: comment.data!.id
      })
      expect(
        (
          await run(admin, () =>
            governance.setSuspended({ ...suspensionInput, isSuspend: true })
          )
        ).serverError?.code
      ).toBe('STEP_UP_REQUIRED')
      expect(await sessions()).toBe(2)
      await db.session.update({
        where: { id: sessionId },
        data: { createdAt: writer.session.createdAt }
      })
      const stale = {
        ...(await command(userId)),
        expectedRole: 100,
        role: 100 as const
      }
      expect(
        (await run(admin, () => governance.setUserRole(stale))).serverError
          ?.code
      ).toBe('CONFLICT')

      // A duplicate audit key forces the final INSERT to fail. The status and
      // both session rows must survive the aborted transaction.
      const duplicate = await db.adminAuditLog.create({
        data: {
          actorKind: 'admin',
          actorId: alice,
          action: suspension.action,
          requestId: suspension.requestId,
          targetType: 'user',
          targetId: userId,
          reason: marker
        }
      })
      await expect(
        run(admin, () => changeUserAccess(suspension))
      ).rejects.toMatchObject({ code: 'P2002' })
      expect(await sessions()).toBe(2)
      await current(member)
      await db.adminAuditLog.delete({ where: { id: duplicate.id } })
      expect(
        (
          await run(admin, () =>
            governance.setSuspended({ ...suspensionInput, isSuspend: true })
          )
        ).data
      ).toBeTruthy()
      expect(await sessions()).toBe(0)
      // An in-flight adapter insert that passed its initial login check must
      // also be rejected at the database boundary.
      await expect(
        db.session.create({
          data: {
            userId,
            token: randomUUID(),
            expiresAt: new Date(Date.now() + 60000)
          }
        })
      ).rejects.toThrow(/Inactive session owner|constraint/i)
      const audit = await db.adminAuditLog.findFirstOrThrow({
        where: { requestId: suspension.requestId, action: 'user.suspend' }
      })
      expect(audit.beforeState).toEqual({ role: 1, isSuspend: false })
      expect(audit.afterState).toEqual({ role: 1, isSuspend: true })
      await expect(current(member)).rejects.toMatchObject({
        code: 'UNAUTHORIZED'
      })
      expect(await run(member, getCurrentActiveUser)).toBeNull()
      expect(await run(member, () => getSafeUserProfileDTO(userId))).toBeNull()
      const denied = await post('sign-in/email', c)
      expect(denied.status).toBe(403)
      expect(
        (await post('update-user', { name: 'Suspended' }, member)).ok
      ).toBe(false)
      const blocked = await run(member, () => submitPasteNormalAction(write))
      expect(blocked?.serverError?.code).toBe('UNAUTHORIZED')
      expect(expire).toHaveBeenCalledWith(
        'better-auth.session_token',
        '',
        expect.objectContaining({ maxAge: 0 })
      )
      expect(
        (await run(member, () => createGistAction(write)))?.serverError?.code
      ).toBe('UNAUTHORIZED')
      expect(
        (
          await run(member, () =>
            commitPasteRevisionAction({ ...write, pasteId })
          )
        )?.serverError?.code
      ).toBe('UNAUTHORIZED')
      expect(
        (
          await run(member, () =>
            createCommentAction({
              pasteId,
              content: marker,
              clientMutationId: randomUUID()
            })
          )
        )?.serverError?.code
      ).toBe('UNAUTHORIZED')
      const mutation = vi.fn()
      await expect(
        withActiveWriter(captured.session, mutation)
      ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
      expect(mutation).not.toHaveBeenCalled()
      expect(await db.paste.count({ where: { poster: 'Test' } })).toBe(1)
      const release = await command(userId)
      await run(admin, () =>
        changeUserAccess({
          ...release,
          action: 'user.suspend',
          isSuspend: false
        })
      )
      await expect(current(member)).rejects.toMatchObject({
        code: 'UNAUTHORIZED'
      })
      const renewed = await login('sign-in/email', c)
      await current(renewed)

      // Simulate an out-of-band suspension with a session due for renewal.
      await db.session.updateMany({
        where: { userId },
        data: { expiresAt: new Date(Date.now() + 60000) }
      })
      await db.user.update({ where: { id: userId }, data: { isSuspend: true } })
      await expect(
        db.session.updateMany({
          where: { userId },
          data: { expiresAt: new Date(Date.now() + 120000) }
        })
      ).rejects.toThrow(/Inactive session owner|constraint/i)
      const refresh = await auth.handler(
        new Request(origin + '/api/auth/get-session', {
          headers: { cookie: renewed }
        })
      )
      expect(await refresh.json()).toBeNull()
      expect(await sessions()).toBe(0)

      const elevate = await command(bob)
      expect(
        (
          await run(admin, () =>
            governance.setUserRole({ ...elevate, role: 100 })
          )
        ).data
      ).toBeTruthy()
      await expect(current(other)).rejects.toMatchObject({
        code: 'UNAUTHORIZED'
      })
      const adminB = await login('sign-in/email', b)
      const demoteA = await command(alice)
      const demoteB = await command(bob)
      const race = await Promise.allSettled([
        run(admin, () =>
          changeUserAccess({ ...demoteB, action: 'user.role', role: 1 })
        ),
        run(adminB, () =>
          changeUserAccess({ ...demoteA, action: 'user.role', role: 1 })
        )
      ])
      expect(race.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
      const loser = race.find((result) => result.status === 'rejected')
      expect(['UNAUTHORIZED', 'FORBIDDEN']).toContain(loser?.reason?.code)
      expect(await db.user.count({ where: activeAdmins })).toBe(1)
      expect(await db.adminAuditLog.count({ where: { reason: marker } })).toBe(
        4
      )
    } finally {
      await db.announcement.deleteMany({ where: { title: marker } })
      await db.paste.deleteMany({ where: { user: { email: { in: emails } } } })
      await db.adminAuditLog.deleteMany({ where: { reason: marker } })
      await db.user.deleteMany({ where: { email: { in: emails } } })
      await db.$disconnect()
    }
  },
  60000
)

async function checkVisibility(
  recipientId: string,
  userId: string,
  pasteId: string
) {
  const now = new Date()
  const future = new Date(+now + 600000)
  const past = new Date(+now - 600000)
  await db.announcement.createMany({
    data: [
      { startsAt: null, content: 'draft' },
      { startsAt: future, content: 'future' },
      { startsAt: past, endsAt: now, content: 'ended' },
      { startsAt: past, deletedAt: now, content: 'deleted' },
      { startsAt: past, content: 'pinned' },
      { startsAt: now, pinned: false, content: 'newer' }
    ].map((item) => ({ title: pasteId, pinned: true, createdAt: now, ...item }))
  })
  expect(await getLiveAnnouncement()).toEqual({
    title: pasteId,
    content: 'pinned'
  })
  await db.announcement.deleteMany({
    where: { title: pasteId, content: { in: ['pinned', 'newer'] } }
  })
  expect(await getLiveAnnouncement()).toBeNull()
  await db.paste.create({
    data: {
      id: pasteId,
      userId,
      poster: 'test',
      content: [],
      revisions: { create: { version: 1, shortHash: 'abcdef', content: [] } }
    }
  })
  const data = { pasteId, userId, content: 'test' }
  const root = await db.comment.create({ data })
  const reply = await db.comment.create({
    data: { ...data, parentId: root.id }
  })
  await db.notification.create({
    data: {
      pasteId,
      commentId: reply.id,
      recipientId,
      actorId: userId,
      type: 'REPLY_TO_COMMENT'
    }
  })
  const visible = async (count: number) => {
    expect(
      await db.comment.count({
        where: { ...visibleCommentWhere(), id: reply.id }
      })
    ).toBe(count)
    expect(await getUnreadNotificationCount(recipientId)).toBe(count)
    expect(
      (await listUserNotifications(recipientId, 'all')).items
    ).toHaveLength(count)
  }
  await visible(1)
  await db.comment.update({ where: { id: reply.id }, data: { hiddenAt: now } })
  await visible(0)
  await db.comment.update({ where: { id: reply.id }, data: { hiddenAt: null } })
  await db.comment.update({ where: { id: root.id }, data: { hiddenAt: now } })
  await visible(0)
  await db.comment.update({ where: { id: root.id }, data: { deletedAt: now } })
  await visible(0)
  await db.comment.update({ where: { id: root.id }, data: { hiddenAt: null } })
  await visible(1)
  expect(await getPasteRevisions(pasteId)).toHaveLength(1)
  await db.paste.update({ where: { id: pasteId }, data: { deletedAt: now } })
  expect(await getPasteRevisions(pasteId)).toEqual([])
  expect(await getUnreadNotificationCount(recipientId)).toBe(0)
}
