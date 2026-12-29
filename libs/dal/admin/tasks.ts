import 'server-only'
import { env } from '@/env.mjs'
import { getEnabledOAuthProviders } from '@/libs/auth/oauth'
import client from '@/libs/prisma/client'
import { listPendingRequests } from '@/libs/services/tasks/refresh'
import { taskKey, readCleanup } from '@/libs/services/tasks/status'
import { readSettingFromPrimary } from '@/libs/dal/settings'
import { requireConsoleAdmin } from './console'

export async function getSystemStatus() {
  await requireConsoleAdmin()
  const healthy = await client.$queryRaw`SELECT 1`.then(
    () => true,
    () => false
  )
  const [latest, jobs, display] = healthy
    ? await Promise.all([
        client.adminAuditLog.findFirst({
          where: taskKey,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { action: true, afterState: true, createdAt: true }
        }),
        listPendingRequests().catch(() => null),
        readSettingFromPrimary('display').catch(() => null)
      ])
    : [null, [], null]
  return {
    healthy,
    display: display && { version: display.version, value: display.value },
    oauth: getEnabledOAuthProviders(),
    comments: env.COMMENTS_PROVIDER ?? 'builtin',
    cleanup: latest ? { ...readCleanup(latest), at: latest.createdAt } : null,
    requests: jobs
      ? [...new Map(jobs.map((j) => [j.requestId, j])).values()]
      : null
  }
}
