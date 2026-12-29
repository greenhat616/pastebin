import 'server-only'
import { env } from '@/env.mjs'
import { ActionError } from '@/libs/action-error'
import { requireAdmin } from './auth'

export async function requireConsoleAdmin() {
  await requireAdmin()
  if (env.ADMIN_CONSOLE_ENABLED !== 'true')
    throw new ActionError('FORBIDDEN', 'errors.forbidden')
}
