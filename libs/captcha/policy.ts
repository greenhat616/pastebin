import { Role } from '@/enums/user'
import {
  contentAction,
  type CaptchaPolicy,
  type CaptchaAction
} from '@/libs/settings/schema'

export type Actor = { emailVerified: boolean; role: number }
export function requiresCaptcha(
  value: CaptchaPolicy,
  action: CaptchaAction,
  forced: readonly CaptchaAction[],
  actor?: Actor
) {
  if (forced.includes(action)) return true
  if (!value.actions[action]) return false
  const content = contentAction.safeParse(action)
  if (!actor || !content.success) return true
  if (actor.emailVerified && value.exemptVerified.includes(content.data))
    return false
  return !(
    actor.role === Role.Admin && value.exemptAdmin.includes(content.data)
  )
}
