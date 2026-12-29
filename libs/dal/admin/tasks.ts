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
  const { user } = await requireConsoleAdmin()
  const healthy = await client.$queryRaw`SELECT 1`.then(
    () => true,
    () => false
  )
  const [latest, jobs, display, mail, captcha] = healthy
    ? await Promise.all([
        client.adminAuditLog.findFirst({
          where: taskKey,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { action: true, afterState: true, createdAt: true }
        }),
        listPendingRequests().catch(() => null),
        readSettingFromPrimary('display').catch(() => null),
        readSettingFromPrimary('mail').catch(() => null),
        readSettingFromPrimary('captcha').catch(() => null)
      ])
    : [null, [], null, null, null]
  return {
    healthy,
    captcha: captcha && {
      version: captcha.version,
      value: captcha.value,
      ready: !!turnstileConfig(),
      forced: forcedActions()
    },
    mail: mail && {
      ...healthCheck(),
      verified: user.emailVerified,
      verification: mail.value.verification,
      graceUntil: mail.value.graceUntil,
      version: mail.version,
      enabled: mail.value.enabled,
      passwordReset: mail.value.passwordReset,
      resetPerAddressHour: mail.value.limits.resetPerAddressHour
    },
    display: display && { version: display.version, value: display.value },
    oauth: getEnabledOAuthProviders(),
    comments: env.COMMENTS_PROVIDER ?? 'builtin',
    cleanup: latest ? { ...readCleanup(latest), at: latest.createdAt } : null,
    requests: jobs
      ? [...new Map(jobs.map((j) => [j.requestId, j])).values()]
      : null
  }
}
