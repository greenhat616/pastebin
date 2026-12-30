import 'server-only'
import { Role } from '@/enums/user'
import type { Prisma } from '@/generated/prisma/client'
import { ActionError } from '@/libs/action-error'
import { SESSION_FRESH_AGE_MS } from '@/libs/dal/auth'
import { lockActiveWriter, type WriterSession } from '@/libs/dal/write-session'

export async function lockAdmin(
  tx: Prisma.TransactionClient,
  session: WriterSession,
  {
    updateUser = false,
    fresh = false
  }: { updateUser?: boolean; fresh?: boolean } = {}
) {
  const { role, sessionAgeMs } = await lockActiveWriter(tx, session, updateUser)
  if (role !== Role.Admin)
    throw new ActionError('FORBIDDEN', 'errors.forbidden')
  // Better Auth may issue timestamps on a host slightly ahead of PostgreSQL.
  if (
    fresh &&
    !(sessionAgeMs >= -30_000 && sessionAgeMs <= SESSION_FRESH_AGE_MS)
  )
    throw new ActionError('STEP_UP_REQUIRED', 'errors.step_up_required')
}
export async function lockRequest(
  tx: Prisma.TransactionClient,
  requestId: string
) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(1346720597,hashtext(${requestId}))`
}
