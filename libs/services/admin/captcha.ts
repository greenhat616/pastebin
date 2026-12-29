import 'server-only'
import { proofSchema } from '@/libs/captcha/proof'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { ActionError } from '@/libs/action-error'
import { requireWrites } from '@/libs/dal/admin/console'
import type { WriterSession } from '@/libs/dal/write-session'
import {
  captchaSchema,
  settingRows,
  type CaptchaPolicy
} from '@/libs/settings/schema'
import { turnstileConfig, forcedActions } from '@/libs/captcha/config'
import { issueAdminTest, verifyAdminTest } from '@/libs/captcha/challenges'
import client from '@/libs/prisma/client'
import { govern, stale, evidence } from './governance'
import { lockAdmin, lockRequest } from './locks'

const version = { expectedVersion: z.int().positive() }
export const captchaCommand = z.strictObject({
  ...evidence,
  ...version,
  value: captchaSchema
})
export const startCommand = z.strictObject(version)
export const finishCommand = z.strictObject({
  ...version,
  requestId: z.uuid(),
  proof: proofSchema
})
const testTarget = {
  targetType: 'system',
  targetId: 'captcha',
  actorKind: 'admin'
}
function state(value: CaptchaPolicy, version: number) {
  return {
    version,
    ...value.actions,
    exemptAdmin: value.exemptAdmin.join(','),
    exemptVerified: value.exemptVerified.join(',')
  }
}

export function saveCaptcha(input: z.infer<typeof captchaCommand>) {
  const command = captchaCommand.parse(input)
  return govern('settings', command, async (tx, actorId) => {
    const where = {
      key: 'captcha',
      schemaVersion: 1,
      version: command.expectedVersion
    }
    const row = await tx.siteSetting.findFirst({
      where,
      omit: { updatedBy: true }
    })
    if (!row) stale()
    const { value: previous, version } = settingRows.captcha.parse(row)
    const { value } = command
    const config = turnstileConfig()
    if (
      (!config && Object.values(value.actions).some(Boolean)) ||
      forcedActions().some((action) => !value.actions[action])
    )
      throw new ActionError('VALIDATION_FAILED', 'admin.ops.captchaUnavailable')
    if (value.actions.login_password && !previous.actions.login_password) {
      const last = await tx.adminAuditLog.findFirst({
        where: { ...testTarget, action: 'captcha.test.result', actorId },
        orderBy: { id: 'desc' },
        select: { afterState: true }
      })
      if (
        !config ||
        !z
          .object({
            code: z.literal('PASSED'),
            generation: z.literal(config.generation),
            version: z.literal(version)
          })
          .safeParse(last?.afterState).success
      )
        throw new ActionError('VALIDATION_FAILED', 'admin.ops.captchaTestFirst')
    }
    const result = await tx.siteSetting.updateMany({
      where,
      data: { value, version: { increment: 1 }, updatedBy: actorId }
    })
    if (!result.count) stale()
    return {
      action: 'settings.update',
      targetId: 'captcha',
      before: state(previous, version),
      after: state(value, version + 1)
    }
  })
}

export async function startCaptchaTest(
  session: WriterSession,
  { expectedVersion }: z.infer<typeof startCommand>
) {
  requireWrites('system')
  const actorId = session.user.id
  const requestId = randomUUID()
  return client.$transaction(async (tx) => {
    await lockAdmin(tx, session)
    const row = await tx.siteSetting.findUniqueOrThrow({
      where: { key: 'captcha' },
      omit: { updatedBy: true }
    })
    if (settingRows.captcha.parse(row).version !== expectedVersion) stale()
    const challenge = await issueAdminTest(
      tx,
      session.session.id,
      actorId,
      requestId,
      expectedVersion
    )
    await tx.adminAuditLog.create({
      data: {
        ...testTarget,
        requestId,
        actorId,
        reason: 'test',
        action: 'captcha.test.request',
        afterState: { provider: challenge.provider, version: expectedVersion }
      },
      select: { id: true }
    })
    return { challenge, requestId }
  })
}
export async function finishCaptchaTest(
  session: WriterSession,
  { requestId, expectedVersion, proof }: z.infer<typeof finishCommand>
) {
  requireWrites('system')
  const actorId = session.user.id
  const identity = { ...testTarget, requestId, actorId }
  const config = turnstileConfig()
  if (!config)
    throw new ActionError('VALIDATION_FAILED', 'admin.ops.captchaUnavailable')
  // Reserve the audit result before leaving the database. No database lock spans siteverify.
  await client.$transaction(async (tx) => {
    await lockAdmin(tx, session)
    await lockRequest(tx, requestId)
    const latest = await tx.adminAuditLog.findFirst({
      where: identity,
      orderBy: { id: 'desc' },
      select: { action: true }
    })
    if (latest?.action !== 'captcha.test.request') stale()
    await tx.adminAuditLog.create({
      data: { ...identity, reason: 'test', action: 'captcha.test.check' },
      select: { id: true }
    })
  })
  const started = Date.now()
  const code = await verifyAdminTest(
    session.session.id,
    requestId,
    expectedVersion,
    proof
  )
  const receipt = {
    provider: 'turnstile',
    code,
    elapsedMs: Date.now() - started,
    requestId
  }
  await client.$transaction(async (tx) => {
    await lockAdmin(tx, session)
    await tx.adminAuditLog.create({
      data: {
        ...identity,
        reason: 'test',
        action: 'captcha.test.result',
        afterState: {
          ...receipt,
          generation: config.generation,
          version: expectedVersion
        }
      },
      select: { id: true }
    })
  })
  return receipt
}
