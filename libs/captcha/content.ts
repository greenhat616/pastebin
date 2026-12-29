import 'server-only'
import { ActionError } from '@/libs/action-error'
import type { requireActiveSession } from '@/libs/dal/admin/auth'
import client from '@/libs/prisma/client'
import {
  visibleCommentWhere,
  visiblePasteWhere
} from '@/libs/prisma/visibility'
import type { CaptchaPolicy, CaptchaAction } from '@/libs/settings/schema'
import { forcedActions } from './config'
import { requiresCaptcha, type Actor } from './policy'
import { browserSubject } from './subject'
import type { ContentTarget } from './targets'

export type Publisher = Awaited<ReturnType<typeof requireActiveSession>> | null

// Only the issuance endpoint accepts a target from the browser. Each write
// constructs its own target and derives identity and exemptions independently.
export function scene(target: ContentTarget, member: boolean): CaptchaAction {
  switch (target.kind) {
    case 'snippet':
      return member ? 'snippet_member' : 'snippet_guest'
    case 'gist':
      return 'gist_create'
    case 'commit':
    case 'revert':
    case 'upgrade':
      return 'gist_revision'
    case 'comment':
      return target.replyId ? 'comment_reply' : 'comment_create'
    case 'edit':
      return 'comment_edit'
  }
}
export function protectedWrite(
  policy: CaptchaPolicy,
  target: ContentTarget,
  actor?: Actor
) {
  return requiresCaptcha(policy, scene(target, !!actor), forcedActions(), actor)
}
export async function publication(
  writer: Publisher,
  target: ContentTarget,
  issue = false
) {
  const subject = await browserSubject(writer?.session.session.id, issue)
  if (!subject)
    throw new ActionError('VALIDATION_FAILED', 'errors.captcha_required')
  // Encode explicit fields in canonical order, including operation and reply/version.
  const key =
    'pasteId' in target
      ? JSON.stringify([
          target.kind,
          target.pasteId,
          target.kind === 'comment'
            ? target.replyId
            : target.kind === 'edit'
              ? target.commentId
              : target.kind === 'revert'
                ? target.targetVersion
                : null
        ])
      : ''
  return {
    subject,
    action: scene(target, !!writer),
    target: key,
    actor: writer?.user
  }
}

export async function checkTarget(target: ContentTarget, userId?: string) {
  if (!('pasteId' in target)) return
  const { pasteId } = target
  const id =
    target.kind === 'comment'
      ? target.replyId
      : target.kind === 'edit'
        ? target.commentId
        : undefined
  const existing = id
    ? await client.comment.findFirst({
        where: {
          id: BigInt(id),
          pasteId,
          ...(target.kind === 'edit' ? { userId } : {}),
          ...visibleCommentWhere(),
          paste: visiblePasteWhere()
        },
        select: { id: true }
      })
    : await client.paste.findFirst({
        where: {
          id: pasteId,
          ...visiblePasteWhere(),
          ...(target.kind === 'comment' ? {} : { userId })
        },
        select: { id: true }
      })
  if (!existing) throw new ActionError('NOT_FOUND', 'errors.not_found')
}
