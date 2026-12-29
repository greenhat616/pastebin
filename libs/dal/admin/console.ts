import 'server-only'
import { env } from '@/env.mjs'
import { ActionError } from '@/libs/action-error'
import { requireAdmin } from './auth'

export async function requireConsoleAdmin() {
  const actor = await requireAdmin()
  if (env.ADMIN_CONSOLE_ENABLED !== 'true')
    throw new ActionError('FORBIDDEN', 'errors.forbidden')
  return actor
}

export type Area = 'users' | 'pastes' | 'comments' | 'announcements'
export function writesEnabled(area: Area | 'system') {
  return (
    env.ADMIN_CONSOLE_ENABLED === 'true' &&
    env.ADMIN_WRITES_ENABLED === 'true' &&
    (area !== 'comments' || (env.COMMENTS_PROVIDER ?? 'builtin') === 'builtin')
  )
}

export function requireWrites(area: Area | 'system') {
  if (!writesEnabled(area))
    throw new ActionError('FORBIDDEN', 'errors.forbidden')
}
