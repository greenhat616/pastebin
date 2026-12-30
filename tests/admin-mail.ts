import { randomUUID } from 'node:crypto'
import { expect, vi } from 'vitest'
import {
  saveMailSettingsAction,
  sendTestMailAction
} from '@/actions/admin/operations'
import { clearLocalSiteSettingsCache } from '@/libs/dal/settings'
import db from '@/libs/prisma/client'

type Run = <T>(fn: () => Promise<T>) => Promise<T>

// Part of the isolated PostgreSQL suite. Only the external HTTP service is fake.
export async function checkMail(
  admin: Run,
  member: Run,
  adminId: string,
  post: (path: string, data: object) => Promise<Response>
) {
  const original = await db.siteSetting.findUniqueOrThrow({
    where: { key: 'mail' }
  })
  const userEmail = randomUUID() + '@example.org'
  const requestId = randomUUID()
  const before = await db.adminAuditLog.aggregate({ _max: { id: true } })
  let link: URL | undefined
  const transport = vi.fn(async (_url: string, init: RequestInit) => {
    const data = JSON.parse(String(init.body))
    if (data.text.includes('/reset-password/')) {
      link = new URL(data.text.split('\n\n')[1])
      return new Response('provider unavailable', { status: 503 })
    }
    return Response.json({ id: 'accepted' })
  })
  vi.stubGlobal('fetch', transport)
  try {
    const command = {
      requestId,
      reason: 'Exercise mail',
      expectedVersion: original.version,
      enabled: true,
      verification: 'off' as const,
      graceUntil: null,
      passwordReset: true,
      resetPerAddressHour: 3
    }
    expect(
      (await member(() => saveMailSettingsAction(command))).serverError?.code
    ).toBe('FORBIDDEN')
    expect((await admin(() => saveMailSettingsAction(command))).data?.id).toBe(
      'mail'
    )
    expect(
      (
        await admin(() =>
          saveMailSettingsAction({ ...command, requestId: randomUUID() })
        )
      ).serverError?.code
    ).toBe('CONFLICT')
    const send = (id = randomUUID()) =>
      admin(() => sendTestMailAction({ requestId: id }))
    expect(
      (await member(() => sendTestMailAction({ requestId: randomUUID() })))
        .serverError?.code
    ).toBe('FORBIDDEN')
    const actor = await db.user.findUniqueOrThrow({ where: { id: adminId } })
    expect(actor.emailVerified).toBe(false)
    const injected = { requestId: randomUUID(), to: userEmail }
    expect(
      (await admin(() => sendTestMailAction(injected))).validationErrors
    ).toBeDefined()
    const attempt = randomUUID()
    const result = await send(attempt)
    expect(result.data?.code).toBe('ACCEPTED')
    expect((await send(attempt)).serverError?.code).toBe('CONFLICT')
    expect((await send()).serverError?.code).toBe('CONFLICT')
    expect(transport).toHaveBeenCalledTimes(1)
    const sent = JSON.parse(String(transport.mock.calls[0][1].body))
    expect(sent.to).toEqual([actor.email])
    // A successful test alone must not enable mandatory verification.
    const activate = await admin(() =>
      saveMailSettingsAction({
        ...command,
        expectedVersion: original.version + 1,
        requestId: randomUUID(),
        verification: 'required_write',
        inboxConfirmed: true
      })
    )
    expect(activate.serverError?.code).toBe('VALIDATION_FAILED')
    const events = await db.adminAuditLog.findMany({
      where: { requestId: attempt },
      orderBy: { id: 'asc' },
      select: {
        action: true,
        reason: true,
        beforeState: true,
        afterState: true,
        targetId: true
      }
    })
    expect(events.map((x) => x.action)).toEqual([
      'mail.test.request',
      'mail.test.result'
    ])
    expect(JSON.stringify(events)).not.toContain(actor.email)
    expect(JSON.stringify(events)).not.toContain(sent.text)

    const registered = await post('sign-up/email', {
      email: userEmail,
      password: randomUUID(),
      name: 'Reset test'
    })
    expect(registered.status).toBe(200)
    const recipient = await db.user.update({
      where: { email: userEmail },
      data: {
        extraFields: {
          hasPassword: false,
          passwordGenerated: true,
          other: 'preserved'
        }
      }
    })
    async function timed(email: string) {
      const started = Date.now()
      const response = await post('request-password-reset', {
        email,
        redirectTo: 'http://localhost:3000/other'
      })
      return {
        status: response.status,
        body: await response.json(),
        ms: Date.now() - started
      }
    }
    const [known, unknown] = await Promise.all([
      timed(userEmail),
      timed(randomUUID() + '@example.org')
    ])
    expect([known.status, unknown.status]).toEqual([200, 200])
    expect(known.body).toEqual(unknown.body)
    expect(Math.min(known.ms, unknown.ms)).toBeGreaterThanOrEqual(2950)
    expect(Math.abs(known.ms - unknown.ms)).toBeLessThan(500)
    expect(transport).toHaveBeenCalledTimes(2)
    expect(link?.searchParams.get('callbackURL')).toBe(
      'http://localhost:3000/auth/password/reset'
    )
    const change = {
      token: link?.pathname.split('/').at(-1),
      newPassword: randomUUID()
    }
    expect((await post('reset-password', change)).status).toBe(200)
    expect((await post('reset-password', change)).status).toBe(400)
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: recipient.id } }))
        .extraFields
    ).toMatchObject({
      hasPassword: true,
      passwordGenerated: false,
      other: 'preserved'
    })
    expect(await db.session.count({ where: { userId: recipient.id } })).toBe(0)
  } finally {
    vi.unstubAllGlobals()
    await db.user.deleteMany({ where: { email: userEmail } })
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
      where: { scope: { in: ['test.hour', 'test.site', 'reset.address'] } }
    })
    clearLocalSiteSettingsCache()
  }
}
