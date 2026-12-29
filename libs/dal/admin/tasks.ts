import 'server-only'
import { env } from '@/env.mjs'
import { getEnabledOAuthProviders } from '@/libs/auth/oauth'
import client from '@/libs/prisma/client'
import { requireConsoleAdmin } from './console'

export async function getSystemStatus() {
  await requireConsoleAdmin()
  const healthy = await client.$queryRaw`SELECT 1`.then(
    () => true,
    () => false
  )
  const latest = healthy
    ? await client.adminAuditLog.findFirst({
        where: {
          action: {
            in: ['cleanup.success', 'cleanup.failed', 'cleanup.started']
          }
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { action: true, createdAt: true }
      })
    : null
  return {
    healthy,
    oauth: getEnabledOAuthProviders(),
    comments: env.COMMENTS_PROVIDER ?? 'builtin',
    cleanup: latest
      ? {
          status:
            latest.action === 'cleanup.success'
              ? ('success' as const)
              : latest.action === 'cleanup.failed'
                ? ('failed' as const)
                : ('running' as const),
          at: latest.createdAt
        }
      : null
  }
}
