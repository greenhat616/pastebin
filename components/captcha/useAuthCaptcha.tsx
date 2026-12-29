'use client'
import { authChallengeAction } from '@/actions/auth-captcha'
import type { AuthAction } from '@/libs/captcha/proof'
import { useCaptchaAttempt } from './useCaptchaAttempt'
export function useAuthCaptcha(action: AuthAction | null) {
  return useCaptchaAttempt(action, () => authChallengeAction(action!))
}
