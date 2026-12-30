import 'server-only'
import {
  checkTarget,
  protectedWrite,
  publication,
  type Publisher
} from '@/libs/captcha/content'
import type { ContentTarget } from '@/libs/captcha/targets'
import type { Proof } from '@/libs/captcha/types'
import { verifyChallenge } from '@/libs/captcha/challenges'
import { getSiteSettings } from '@/libs/dal/settings'
import { canPublish } from '@/libs/settings/publishing'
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
  const [actor] = await tx.$queryRaw<
    {
      role: number
      sessionAgeMs: number
      emailVerified: boolean
      createdAt: Date
    }[]
  >`
    SELECT u.role, u.email_verified AS "emailVerified", u.created_at AS "createdAt",
           EXTRACT(EPOCH FROM (
             (clock_timestamp() AT TIME ZONE 'UTC') - s.created_at
           ))::double precision * 1000 AS "sessionAgeMs"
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

// Only public content mutations opt in. Removal, account recovery, and
// notification management continue to use withActiveWriter.
export async function withPublisher<T>(
  writer: Publisher,
  target: ContentTarget,
  proof: Proof | undefined,
  write: (tx: Prisma.TransactionClient) => Promise<T>,
  replay?: (tx: Prisma.TransactionClient) => Promise<T | undefined>
) {
  const { mail, captcha } = await getSiteSettings()
  if (!canPublish(mail.value, writer?.user ?? null))
    throw new ActionError(
      writer ? 'FORBIDDEN' : 'UNAUTHORIZED',
      writer ? 'errors.verify_to_publish' : 'errors.sign_in_to_publish'
    )
  // Never hold user/session locks during provider I/O. A spent proof cannot
  // become valid again if the subsequent content transaction rolls back.
  const required = protectedWrite(captcha.value, target, writer?.user)
  if (required) {
    if (replay) {
      const existing = await replay(client)
      if (existing !== undefined) return existing
    }
    if (target.kind === 'comment' && target.replyId) await checkTarget(target)
    if (
      !proof ||
      (await verifyChallenge(await publication(writer, target), proof)) !==
        'PASSED'
    )
      throw new ActionError('VALIDATION_FAILED', 'errors.captcha_required')
  }
  const apply = async (tx: Prisma.TransactionClient) => {
    const actor = writer ? await lockActiveWriter(tx, writer.session) : null
    const current = await getSiteSettings()
    if (!canPublish(current.mail.value, actor))
      throw new ActionError(
        actor ? 'FORBIDDEN' : 'UNAUTHORIZED',
        actor ? 'errors.verify_to_publish' : 'errors.sign_in_to_publish'
      )
    if (
      protectedWrite(current.captcha.value, target, actor ?? undefined) &&
      (!required || current.captcha.version !== captcha.version)
    )
      throw new ActionError('VALIDATION_FAILED', 'errors.captcha_required')
    return write(tx)
  }
  return writer || required ? client.$transaction(apply) : apply(client)
}
