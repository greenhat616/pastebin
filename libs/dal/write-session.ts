import 'server-only'
import { ActionError } from '@/libs/action-error'
import type { AuthSession } from '@/libs/auth'
import { Prisma } from '@/generated/prisma/client'
import client, { appTable } from '@/libs/prisma/client'

export type WriterSession = Pick<AuthSession, 'session' | 'user'>

/** Hold both rows until commit, even if the original middleware check was cached. */
export async function lockActiveWriter(
  tx: Prisma.TransactionClient,
  session: WriterSession,
  updateUser = false
) {
  const userLock = updateUser
    ? Prisma.sql`FOR UPDATE OF u`
    : Prisma.sql`FOR SHARE OF u`
  const [actor] = await tx.$queryRaw<{ role: number; issued: Date }[]>`
    SELECT u.role, s.created_at AS issued
    FROM ${appTable('users')} u JOIN ${appTable('sessions')} s ON s.user_id = u.id
    WHERE u.id = ${session.user.id} AND s.id = ${session.session.id}
      AND NOT u.is_suspend AND u.deleted_at IS NULL
      AND s.expires_at > (clock_timestamp() AT TIME ZONE 'UTC')
    ${userLock} FOR SHARE OF s`
  if (!actor) throw new ActionError('UNAUTHORIZED', 'errors.unauthorized')
  return actor
}

export function withActiveWriter<T>(
  session: WriterSession,
  write: (tx: Prisma.TransactionClient) => Promise<T>,
  updateUser = false
) {
  return client.$transaction(async (tx) => {
    await lockActiveWriter(tx, session, updateUser)
    return write(tx)
  })
}
