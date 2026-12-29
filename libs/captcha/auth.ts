import 'server-only'
import { APIError, getAuthoritativeSessionFromCtx } from 'better-auth/api'
import { getSiteSettings } from '@/libs/dal/settings'
import { verifyChallenge } from './challenges'
import { requiresCaptcha } from './policy'
import { forcedActions } from './config'
import { readProof, type AuthAction } from './proof'

export const guestCookie = 'pesto_captcha_guest'
export type Endpoint = Parameters<typeof getAuthoritativeSessionFromCtx>[0]
export const captchaDenied = () =>
  new APIError('FORBIDDEN', {
    code: 'CAPTCHA_REQUIRED',
    message: 'Complete verification and try again.'
  })
export async function authPolicy(action: AuthAction) {
  const { captcha } = await getSiteSettings()
  return requiresCaptcha(captcha.value, action, forcedActions())
    ? captcha.version
    : null
}
export function guestSubject(cookie?: string | null) {
  return cookie && /^[a-f0-9-]{36}$/.test(cookie) ? 'guest:' + cookie : ''
}
const paths = new Map<string, AuthAction>([
  ['/sign-in/email', 'login_password'],
  ['/sign-up/email', 'signup_password'],
  ['/request-password-reset', 'reset_request'],
  ['/reset-password', 'reset_complete'],
  ['/send-verification-email', 'verify_resend']
])
export async function enforceAuthCaptcha(ctx: Endpoint) {
  const action = paths.get(ctx.path)
  if (!action) return
  try {
    if (!(await authPolicy(action))) return
    const session = await getAuthoritativeSessionFromCtx(ctx)
    const subject = session
      ? 'session:' + session.session.id
      : guestSubject(ctx.getCookie(guestCookie))
    if (
      subject &&
      (action !== 'verify_resend' || session) &&
      (await verifyChallenge(
        { action, subject, target: '' },
        readProof(ctx.headers)
      )) === 'PASSED'
    )
      return
  } catch {
    // A policy or provider failure must not reach the credential or mailbox lookup.
  }
  throw captchaDenied()
}
