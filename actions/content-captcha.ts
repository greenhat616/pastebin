'use server'
import { publicActionClient, ActionError } from '@/libs/safe-action'
import { getSiteSettings } from '@/libs/dal/settings'
import { optionalPasteWriter } from '@/libs/dal/paste-writer'
import { requireActiveSession } from '@/libs/dal/admin/auth'
import { canPublish } from '@/libs/settings/publishing'
import { contentTarget } from '@/libs/captcha/targets'
import { issueChallenge } from '@/libs/captcha/challenges'
import { requiresCaptcha } from '@/libs/captcha/policy'
import { forcedActions } from '@/libs/captcha/config'
import {
  scene,
  publication,
  protectedWrite,
  checkTarget
} from '@/libs/captcha/content'

export const contentChallengeAction = publicActionClient
  .metadata({ actionName: 'contentChallenge' })
  .inputSchema(contentTarget)
  .action(async ({ parsedInput: target }) => {
    const { captcha, mail } = await getSiteSettings()
    const forced = forcedActions()
    if (
      !requiresCaptcha(captcha.value, scene(target, true), forced) &&
      (target.kind !== 'snippet' ||
        !requiresCaptcha(captcha.value, 'snippet_guest', forced))
    )
      return { required: false as const }
    const writer =
      target.kind === 'snippet'
        ? await optionalPasteWriter()
        : await requireActiveSession()
    if (!canPublish(mail.value, writer?.user ?? null))
      throw new ActionError(
        writer ? 'FORBIDDEN' : 'UNAUTHORIZED',
        writer ? 'errors.verify_to_publish' : 'errors.sign_in_to_publish'
      )
    if (!protectedWrite(captcha.value, target, writer?.user))
      return { required: false as const }
    await checkTarget(target, writer?.user.id)
    return issueChallenge(await publication(writer, target, true))
  })
