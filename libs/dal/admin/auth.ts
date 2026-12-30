import 'server-only'
import { Role } from '@/enums/user'
import { ActionError } from '@/libs/action-error'
import { getCurrentSession, getCurrentUserAuthRecord } from '@/libs/dal/auth'

/** Server context only. Never serialize the session or take identity from input. */
export async function requireActiveSession() {
  const session = await getCurrentSession()
  if (!session?.user?.id || !session.session?.id) {
    throw new ActionError('UNAUTHORIZED', 'errors.unauthorized')
  }
  const record = await getCurrentUserAuthRecord()
  if (!record || record.id !== session.user.id || record.deletedAt) {
    throw new ActionError('UNAUTHORIZED', 'errors.unauthorized')
  }
  if (record.isSuspend) {
    throw new ActionError('ACCOUNT_SUSPENDED', 'errors.account_suspended')
  }
  const { id, email, name, avatar, website, bio, role, isSuspend } = record
  return {
    session,
    user: {
      id,
      email,
      name,
      avatar,
      website,
      bio,
      role,
      isSuspend,
      createdAt: record.createdAt,
      emailVerified: record.emailVerified
    }
  }
}

export async function requireAdmin() {
  const ctx = await requireActiveSession()
  if (ctx.user.role !== Role.Admin) {
    throw new ActionError('FORBIDDEN', 'errors.forbidden')
  }
  return ctx
}
