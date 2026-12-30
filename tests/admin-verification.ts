import { randomUUID } from 'node:crypto'
import { expect, vi } from 'vitest'
import {
  saveMailSettingsAction,
  sendTestMailAction
} from '@/actions/admin/operations'
import {
  submitPasteNormalAction,
  createGistAction,
  deletePasteAction,
  commitPasteRevisionAction
} from '@/actions/paste'
import { createCommentAction } from '@/actions/comments'
import { auth } from '@/libs/auth'
import { clearLocalSiteSettingsCache } from '@/libs/dal/settings'
import db from '@/libs/prisma/client'
import { mailSchema } from '@/libs/settings/schema'

type Run = <T>(fn: () => Promise<T>) => Promise<T>

export async function checkVerification(
  admin: Run,
  member: Run,
  adminId: string,
  userId: string,
  post: (path: string, body: object, cookie?: string) => Promise<Response>,
  cookie: string,
  adminCookie: string
) {
  const original = await db.siteSetting.findUniqueOrThrow({
    where: { key: 'mail' }
  })
  const { email, extraFields } = await db.user.findUniqueOrThrow({
    where: { id: userId }
  })
  const before = await db.adminAuditLog.aggregate({ _max: { id: true } })
  const marker = randomUUID()
  const write = {
    poster: 'Test',
    content: marker,
    syntax: 'text',
    expiration: 3600,
    redirect: false
  }
  const ids: string[] = []
  const send = (address = email, session = cookie) =>
    post(
      'send-verification-email',
      { email: address, callbackURL: '/other' },
      session
    )
  const row = async () =>
    mailSchema.parse(
      (await db.siteSetting.findUniqueOrThrow({ where: { key: 'mail' } })).value
    )
  let version = original.version
  const change = async (
    verification: 'off' | 'optional' | 'required_write',
    graceUntil: string | null = null,
    inboxConfirmed = true
  ) => {
    const saved = await admin(() =>
      saveMailSettingsAction({
        enabled: true,
        verification,
        inboxConfirmed,
        graceUntil,
        passwordReset: false,
        resetPerAddressHour: 3,
        expectedVersion: version,
        requestId: randomUUID(),
        reason: 'Verify publishing access'
      })
    )
    if (saved.data) version++
    return saved
  }
  let link: URL | undefined
  let messages = 0
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const data = JSON.parse(String(init.body))
    if (data.text.includes('/verify-email')) {
      messages++
      link = new URL(data.text.split('\n\n')[1])
    }
    return Response.json({ id: 'accepted' })
  })
  try {
    await db.user.update({
      where: { id: userId },
      data: { extraFields: { hasPassword: false, passwordGenerated: true } }
    })
    const key = await db.passkey.create({
      data: {
        userId,
        publicKey: 'fixture',
        credentialID: randomUUID(),
        deviceType: 'singleDevice',
        backedUp: false
      }
    })
    const denied = await post('passkey/delete-passkey', { id: key.id }, cookie)
    expect(denied.status).toBe(400)
    expect((await denied.json()).code).toBe('LAST_AUTH_METHOD')
    expect(await db.passkey.count({ where: { userId } })).toBe(1)
    expect((await change('off')).data?.id).toBe('mail')
    expect((await send()).status).toBe(403)
    const actor = await db.user.findUniqueOrThrow({ where: { id: adminId } })
    expect(actor.emailVerified).toBe(false)
    expect((await send(email, adminCookie)).status).toBe(403)
    expect((await send(actor.email, adminCookie)).status).toBe(200)
    expect(messages).toBe(1)
    expect((await auth.handler(new Request(link!))).status).toBe(302)
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: adminId } }))
        .emailVerified
    ).toBe(true)
    messages = 0
    expect((await change('optional')).data?.id).toBe('mail')
    const guest = await submitPasteNormalAction(write)
    ids.push(guest.data!.id)
    expect((await send(email, '')).status).toBe(401)
    expect((await send(randomUUID() + '@example.org')).status).toBe(403)
    expect(messages).toBe(0)
    expect((await change('required_write')).serverError?.code).toBe(
      'VALIDATION_FAILED'
    )
    expect(
      (await admin(() => sendTestMailAction({ requestId: randomUUID() }))).data
        ?.code
    ).toBe('ACCEPTED')
    expect(
      (await change('required_write', null, false)).serverError?.code
    ).toBe('VALIDATION_FAILED')
    const grace = new Date(Date.now() + 3600000).toISOString()
    expect((await change('required_write', grace)).data?.id).toBe('mail')
    const start = (await row()).requiredSince
    expect(start).toBeTruthy()
    expect((await submitPasteNormalAction(write)).serverError?.code).toBe(
      'UNAUTHORIZED'
    )
    const gist = await member(() => createGistAction(write))
    const pasteId = gist.data!.id
    ids.push(pasteId)
    expect((await change('required_write')).data?.id).toBe('mail')
    expect((await row()).requiredSince).toBe(start)
    expect(
      (await member(() => submitPasteNormalAction(write))).serverError?.code
    ).toBe('FORBIDDEN')
    expect(
      (await member(() => createGistAction(write))).serverError?.code
    ).toBe('FORBIDDEN')
    expect(
      (
        await member(() =>
          commitPasteRevisionAction({ ...write, content: 'edit', pasteId })
        )
      ).serverError?.code
    ).toBe('FORBIDDEN')
    expect(
      (
        await member(() =>
          createCommentAction({
            pasteId,
            content: marker,
            clientMutationId: randomUUID()
          })
        )
      ).serverError?.code
    ).toBe('FORBIDDEN')
    expect(
      (await member(() => deletePasteAction({ id: pasteId }))).data?.id
    ).toBe(pasteId)
    const statuses = await Promise.all([send(), send()])
    expect(statuses.map((r) => r.status).sort()).toEqual([200, 429])
    expect(messages).toBe(1)
    await db.actionRateBucket.deleteMany({
      where: { scope: 'verify.cooldown' }
    })
    await db.actionRateBucket.updateMany({
      where: { scope: 'verify.day' },
      data: { count: 5 }
    })
    expect((await send()).status).toBe(429)
    expect(messages).toBe(1)
    expect(link?.searchParams.get('callbackURL')).toBe(
      'http://localhost:3000/dashboard/settings'
    )
    const sessions = () => db.session.count({ where: { userId } })
    const count = await sessions()
    const verified = () =>
      db.user.findUniqueOrThrow({
        where: { id: userId },
        select: { emailVerified: true, emailVerifiedAt: true }
      })
    const click = async () => (await auth.handler(new Request(link!))).status
    expect(await click()).toBe(302)
    const first = await verified()
    expect(first.emailVerified).toBe(true)
    expect(first.emailVerifiedAt).toBeInstanceOf(Date)
    expect(await click()).toBe(302)
    expect(await verified()).toEqual(first)
    expect(await sessions()).toBe(count)
    expect((await send()).status).toBe(403)
    const published = await member(() => submitPasteNormalAction(write))
    ids.push(published.data!.id)
    expect((await change('optional')).data?.id).toBe('mail')
    expect((await row()).requiredSince).toBeNull()
  } finally {
    vi.unstubAllGlobals()
    await db.user.update({
      where: { id: userId },
      data: { extraFields: extraFields! }
    })
    await db.passkey.deleteMany({ where: { userId } })
    await db.paste.deleteMany({ where: { id: { in: ids } } })
    await db.user.updateMany({
      where: { id: { in: [userId, adminId] } },
      data: { emailVerified: false, emailVerifiedAt: null }
    })
    await db.siteSetting.update({
      where: { key: 'mail' },
      data: {
        value: original.value!,
        version: original.version,
        updatedAt: original.updatedAt,
        updatedBy: original.updatedBy
      }
    })
    await db.adminAuditLog.deleteMany({
      where: { id: { gt: before._max.id ?? BigInt(0) } }
    })
    await db.actionRateBucket.deleteMany({
      where: {
        scope: {
          in: ['test.hour', 'test.site', 'verify.cooldown', 'verify.day']
        }
      }
    })
    clearLocalSiteSettingsCache()
  }
}
