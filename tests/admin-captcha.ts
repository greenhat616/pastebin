import { randomUUID } from 'node:crypto'
import { expect, vi } from 'vitest'
import { env } from '@/env.mjs'
import {
  startCaptchaTestAction,
  finishCaptchaTestAction,
  saveCaptchaSettingsAction
} from '@/actions/admin/operations'
import { issueChallenge, verifyChallenge } from '@/libs/captcha/challenges'
import { clearLocalSiteSettingsCache } from '@/libs/dal/settings'
import { captchaSchema } from '@/libs/settings/schema'
import { cleanupExpired } from '@/libs/services/tasks/cleanup-expired'
import db from '@/libs/prisma/client'

type Run = <T>(fn: () => Promise<T>) => Promise<T>

// The real session middleware, challenge store, policy cache and audit log run
// against the local disposable database. Only Cloudflare is replaced.
export async function checkCaptcha(admin: Run, member: Run) {
  const original = await db.siteSetting.findUniqueOrThrow({
    where: { key: 'captcha' }
  })
  const before = await db.adminAuditLog.aggregate({ _max: { id: true } })
  const value = captchaSchema.parse(original.value)
  const oldKey = env.TURNSTILE_SECRET_KEY
  let version = original.version
  const command = () => ({
    value,
    expectedVersion: version,
    requestId: randomUUID(),
    reason: 'Exercise verification'
  })
  const save = async () => {
    const result = await admin(() => saveCaptchaSettingsAction(command()))
    if (result.data) version++
    return result
  }
  const begin = () =>
    admin(() => startCaptchaTestAction({ expectedVersion: version }))
  const operation = {
    action: 'snippet_guest' as const,
    subject: randomUUID(),
    target: randomUUID()
  }
  let calls = 0
  let answer: Record<string, unknown> = {}
  let timeout = false
  let aborted = false
  let changePolicy = false
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (
      url !== 'https://challenges.cloudflare.com/turnstile/v0/siteverify' ||
      init.method !== 'POST' ||
      init.redirect !== 'error'
    )
      throw new Error('Unexpected request')
    calls++
    if (timeout) {
      init.signal?.addEventListener('abort', () => {
        aborted = true
      })
      return new Promise<Response>(() => {})
    }
    if (changePolicy) {
      await db.siteSetting.update({
        where: { key: 'captcha' },
        data: { version: { increment: 1 } }
      })
    }
    return Response.json(answer)
  })
  function allow(cdata: string, action: string) {
    answer = { success: true, hostname: 'app.example.org', action, cdata }
  }
  async function issue() {
    const challenge = await issueChallenge(operation)
    if (!challenge.required) throw Error('Missing challenge')
    allow(challenge.id, challenge.action)
    return { challengeId: challenge.id, token: randomUUID() }
  }
  const state = async (id: string) =>
    db.captchaChallenge.findUnique({
      where: { id },
      select: { state: true, consumedAt: true }
    })
  try {
    expect(
      (await member(() => startCaptchaTestAction({ expectedVersion: version })))
        .serverError?.code
    ).toBe('FORBIDDEN')
    expect(await issueChallenge(operation)).toEqual({ required: false })
    expect(await verifyChallenge(operation)).toBe('SKIPPED')
    expect(calls).toBe(0)
    value.actions.login_password = true
    value.actions.snippet_guest = true
    expect((await save()).serverError?.code).toBe('VALIDATION_FAILED')
    const started = (await begin()).data!
    expect(started.challenge.action).toBe('admin_test')
    expect((await begin()).serverError?.code).toBe('CONFLICT')
    const proof = { challengeId: started.challenge.id, token: randomUUID() }
    const finish = () =>
      admin(() =>
        finishCaptchaTestAction({
          proof,
          expectedVersion: version,
          requestId: started.requestId
        })
      )
    allow(proof.challengeId, 'admin_test')
    expect((await finish()).data?.code).toBe('PASSED')
    expect((await finish()).serverError?.code).toBe('CONFLICT')
    const audit = await db.adminAuditLog.findMany({
      where: { requestId: started.requestId },
      select: { action: true, afterState: true }
    })
    expect(audit).toHaveLength(3)
    expect(JSON.stringify(audit).includes(proof.token)).toBe(false)
    expect(JSON.stringify(audit).includes(oldKey!)).toBe(false)
    Object.assign(env, { TURNSTILE_SECRET_KEY: randomUUID() })
    expect((await save()).serverError?.code).toBe('VALIDATION_FAILED')
    Object.assign(env, { TURNSTILE_SECRET_KEY: oldKey })
    const oldCommand = command()
    expect((await save()).data?.id).toBe('captcha')
    expect(
      (await admin(() => saveCaptchaSettingsAction(oldCommand))).serverError
        ?.code
    ).toBe('CONFLICT')
    expect(await verifyChallenge(operation, proof)).toBe('REJECTED')
    expect(calls).toBe(1)

    const first = await issue()
    expect(
      await verifyChallenge({ ...operation, subject: randomUUID() }, first)
    ).toBe('REJECTED')
    expect(
      await verifyChallenge({ ...operation, target: randomUUID() }, first)
    ).toBe('REJECTED')
    expect(
      await verifyChallenge({ ...operation, action: 'login_password' }, first)
    ).toBe('REJECTED')
    expect(
      await verifyChallenge(operation, { ...first, token: 'x'.repeat(2049) })
    ).toBe('REJECTED')
    const concurrent = await Promise.all(
      Array.from({ length: 8 }, () => verifyChallenge(operation, first))
    )
    expect(concurrent.filter((x) => x === 'PASSED')).toHaveLength(1)
    expect(calls).toBe(2)
    expect(await state(first.challengeId)).toMatchObject({
      state: 'consumed',
      consumedAt: expect.any(Date)
    })
    const second = await issue()
    expect(
      await verifyChallenge(operation, { ...second, token: first.token })
    ).not.toBe('PASSED')
    expect(calls).toBe(2)
    expect((await state(second.challengeId))?.state).toBe('issued')
    for (const patch of [
      { hostname: 'other.app.example.org' },
      { action: 'admin_test' },
      { cdata: randomUUID() },
      { success: 'true' }
    ]) {
      const attempt = await issue()
      Object.assign(answer, patch)
      expect(await verifyChallenge(operation, attempt)).toBe('INVALID')
      expect(await state(attempt.challengeId)).toEqual({
        state: 'verifying',
        consumedAt: null
      })
      expect(await verifyChallenge(operation, attempt)).toBe('REJECTED')
    }
    const expired = await issue()
    await db.captchaChallenge.update({
      where: { id: expired.challengeId },
      data: { expiresAt: new Date(0) }
    })
    expect(await verifyChallenge(operation, expired)).toBe('REJECTED')
    await cleanupExpired()
    expect(await state(expired.challengeId)).toBeNull()
    expect((await state(first.challengeId))?.state).toBe('consumed')
    const one = await issue()
    const two = await issue()
    const previous = calls
    const duplicates = await Promise.all([
      verifyChallenge(operation, one),
      verifyChallenge(operation, { ...two, token: one.token })
    ])
    expect(
      duplicates.filter((code) => code === 'PASSED').length
    ).toBeLessThanOrEqual(1)
    expect(calls - previous).toBe(1)
    // Both challenges have the same session. Only the winner ever claims the digest.
    expect(
      await db.captchaChallenge.count({
        where: {
          id: { in: [one.challengeId, two.challengeId] },
          tokenDigest: { not: null }
        }
      })
    ).toBe(1)
    operation.subject = randomUUID()
    const slow = await issue()
    timeout = true
    expect(await verifyChallenge(operation, slow)).toBe('TIMEOUT')
    expect(aborted).toBe(true)
    expect((await state(slow.challengeId))?.state).toBe('verifying')
    timeout = false
    changePolicy = true
    const pending = await issue()
    expect(await verifyChallenge(operation, pending)).toBe('REJECTED')
    expect((await state(pending.challengeId))?.state).toBe('verifying')
  } finally {
    Object.assign(env, { TURNSTILE_SECRET_KEY: oldKey })
    vi.unstubAllGlobals()
    await db.captchaChallenge.deleteMany()
    await db.actionRateBucket.deleteMany({
      where: { scope: { in: ['captcha.admin', 'captcha.issue'] } }
    })
    await db.siteSetting.update({
      where: { key: 'captcha' },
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
    clearLocalSiteSettingsCache()
  }
}
