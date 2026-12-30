import 'server-only'
import { env } from '@/env.mjs'
import { getEnabledOAuthProviders } from '@/libs/auth/oauth'
import client from '@/libs/prisma/client'
import { listPendingRequests } from '@/libs/services/tasks/refresh'
import { taskKey, readCleanup } from '@/libs/services/tasks/status'
import { readSettingFromPrimary } from '@/libs/dal/settings'
import { turnstileConfig, forcedActions } from '@/libs/captcha/config'
import { healthCheck } from '@/libs/mail/config'
import { requireConsoleAdmin } from './console'

export async function getSystemStatus() {
  await requireConsoleAdmin()
  const healthy = await client.$queryRaw`SELECT 1`.then(
    () => true,
    () => false
  )
  const [latest, jobs] = healthy
    ? await Promise.all([
        client.adminAuditLog.findFirst({
          where: taskKey,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { action: true, afterState: true, createdAt: true }
        }),
        listPendingRequests().catch(() => null)
      ])
    : [null, []]
  return {
    healthy,
    mail: healthCheck(),
    captchaReady: !!turnstileConfig(),
    oauth: getEnabledOAuthProviders(),
    comments: env.COMMENTS_PROVIDER ?? 'builtin',
    cleanup: latest ? { ...readCleanup(latest), at: latest.createdAt } : null,
    requests: jobs
      ? [...new Map(jobs.map((j) => [j.requestId, j])).values()]
      : null
  }
}

export async function getDisplaySettings() {
  await requireConsoleAdmin()
  const display = await readSettingFromPrimary('display').catch(() => null)
  return display && { version: display.version, value: display.value }
}

export async function getMailSettings() {
  const { user } = await requireConsoleAdmin()
  const mail = await readSettingFromPrimary('mail').catch(() => null)
  return (
    mail && {
      ...healthCheck(),
      email: user.email,
      verified: user.emailVerified,
      verification: mail.value.verification,
      graceUntil: mail.value.graceUntil,
      version: mail.version,
      enabled: mail.value.enabled,
      passwordReset: mail.value.passwordReset,
      resetPerAddressHour: mail.value.limits.resetPerAddressHour
    }
  )
}

export async function getCaptchaSettings() {
  await requireConsoleAdmin()
  const captcha = await readSettingFromPrimary('captcha').catch(() => null)
  return (
    captcha && {
      version: captcha.version,
      value: captcha.value,
      ready: !!turnstileConfig(),
      forced: forcedActions()
    }
  )
}
