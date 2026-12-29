import 'server-only'
import { z } from 'zod'
import { ActionError } from '@/libs/action-error'
import { requireAdmin } from '@/libs/dal/admin/auth'
import { requireWrites } from '@/libs/dal/admin/console'
import { healthCheck } from '@/libs/mail/config'
import { dispatchMail } from '@/libs/mail/dispatch'
import { takeQuota } from '@/libs/mail/limits'
import client from '@/libs/prisma/client'
import { mailSchema, settingRows } from '@/libs/settings/schema'
import { evidence, govern, stale } from './governance'
import { lockAdmin, lockRequest } from './locks'

export const mailCommand = z.strictObject({
  ...evidence,
  expectedVersion: z.int().positive(),
  enabled: z.boolean(),
  verification: mailSchema.shape.verification,
  graceUntil: z.iso.datetime().nullable(),
  inboxConfirmed: z.boolean().optional(),
  passwordReset: z.boolean(),
  resetPerAddressHour: z.int().min(1).max(20)
})
export function saveMailSettings(input: z.infer<typeof mailCommand>) {
  const command = mailCommand.parse(input)
  return govern('settings', command, async (tx, actorId) => {
    const where = {
      key: 'mail',
      schemaVersion: 1,
      version: command.expectedVersion
    }
    const current = await tx.siteSetting.findFirst({
      where,
      omit: { updatedBy: true }
    })
    if (!current) stale()
    const { value, version } = settingRows.mail.parse(current)
    const health = healthCheck()
    if (command.enabled && !health.ready)
      throw new ActionError('VALIDATION_FAILED', 'admin.ops.mailUnavailable')
    const { verification, graceUntil } = command
    const required = verification === 'required_write'
    if (!command.enabled && required)
      throw new ActionError('CONFLICT', 'admin.ops.mailRequired')
    const now = new Date()
    if (
      graceUntil &&
      (!required ||
        (graceUntil !== value.graceUntil &&
          Date.parse(graceUntil) <= now.getTime()))
    )
      throw new ActionError('VALIDATION_FAILED', 'admin.ops.invalidGrace')
    const activating = required && value.verification !== 'required_write'
    const requiredSince = required
      ? activating
        ? now.toISOString()
        : value.requiredSince
      : null
    if (activating) {
      const tested = await tx.adminAuditLog.findFirst({
        where: {
          actorKind: 'admin',
          actorId,
          action: 'mail.test.result',
          targetType: 'system',
          targetId: 'mail',
          afterState: { path: ['provider'], equals: health.provider }
        },
        orderBy: { id: 'desc' },
        select: { afterState: true }
      })
      if (
        !command.inboxConfirmed ||
        !z.object({ code: z.literal('ACCEPTED') }).safeParse(tested?.afterState)
          .success ||
        !(await tx.user.findFirst({
          where: { id: actorId, emailVerified: true },
          select: { id: true }
        }))
      )
        throw new ActionError('VALIDATION_FAILED', 'admin.ops.mailTestFirst')
    }
    const { enabled, passwordReset, resetPerAddressHour } = command
    const result = await tx.siteSetting.updateMany({
      where,
      data: {
        value: {
          ...value,
          verification,
          requiredSince,
          graceUntil,
          enabled,
          passwordReset,
          limits: { ...value.limits, resetPerAddressHour }
        },
        version: { increment: 1 },
        updatedBy: actorId
      }
    })
    if (!result.count) stale()
    return {
      action: 'settings.update',
      targetId: 'mail',
      before: {
        version,
        enabled: value.enabled,
        verification: value.verification,
        requiredSince: value.requiredSince,
        graceUntil: value.graceUntil,
        passwordReset: value.passwordReset,
        resetPerAddressHour: value.limits.resetPerAddressHour
      },
      after: {
        version: version + 1,
        ...(activating
          ? { inboxConfirmed: true, provider: health.provider }
          : {}),
        verification,
        requiredSince,
        graceUntil,
        enabled,
        passwordReset,
        resetPerAddressHour
      }
    }
  })
}

export const testCommand = z.strictObject({ requestId: z.uuid() })

export async function sendTestMail(
  input: z.infer<typeof testCommand>,
  locale: string
) {
  const { requestId } = testCommand.parse(input)
  const { session, user } = await requireAdmin({ fresh: true })
  requireWrites('system')
  const identity = { actorKind: 'admin', actorId: user.id, requestId }
  const audit = {
    ...identity,
    targetType: 'system',
    targetId: 'mail',
    reason: 'test'
  }
  const reservation = await client.$transaction(async (tx) => {
    await lockAdmin(tx, session, true)
    await lockRequest(tx, requestId)
    if (
      await tx.adminAuditLog.findFirst({
        where: identity,
        select: { id: true }
      })
    )
      stale()
    const current = await tx.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { email: true, emailVerified: true }
    })
    // The actor lock serializes the rolling minute even across bucket boundaries.
    const recent = await tx.adminAuditLog.findFirst({
      where: {
        actorKind: 'admin',
        actorId: user.id,
        action: 'mail.test.request',
        createdAt: { gt: new Date(Date.now() - 60000) }
      },
      select: { id: true }
    })
    const denied = !current.emailVerified
      ? 'UNVERIFIED'
      : recent ||
          !(await takeQuota(tx, 'test.hour', user.id, 5)) ||
          !(await takeQuota(tx, 'test.site', 'all', 20))
        ? 'RATE_LIMITED'
        : null
    await tx.adminAuditLog.create({
      data: {
        ...audit,
        action: denied ? 'mail.test.denied' : 'mail.test.request',
        afterState: denied
          ? { code: denied }
          : { provider: healthCheck().provider }
      },
      select: { id: true }
    })
    return { denied, to: current.email }
  })
  if (reservation.denied === 'UNVERIFIED')
    throw new ActionError('FORBIDDEN', 'admin.ops.mailUnverified')
  if (reservation.denied) throw new ActionError('CONFLICT', 'admin.ops.limited')

  // The committed reservation prevents replays even if the provider accepted
  // a request but the result could not be written. Never hold locks over HTTP.
  const result = await dispatchMail({
    kind: 'test',
    userId: user.id,
    to: reservation.to,
    locale: locale === 'zh-CN' ? 'zh-CN' : 'en'
  })
  const diagnostic = { ...result, requestId }
  await client.adminAuditLog.create({
    data: { ...audit, action: 'mail.test.result', afterState: diagnostic },
    select: { id: true }
  })
  return diagnostic
}
