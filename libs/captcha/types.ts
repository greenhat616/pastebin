import type { CaptchaAction } from '@/libs/settings/schema'

export type ChallengeAction = CaptchaAction | 'admin_test'
export type Challenge = {
  required: true
  provider: 'turnstile'
  siteKey: string
  action: ChallengeAction
  id: string
  expiresAt: number
}
export type PublicChallenge = Challenge | { required: false }
export type Proof = { challengeId: string; token: string }
export type Verdict =
  'PASSED' | 'INVALID' | 'UNAVAILABLE' | 'TIMEOUT' | 'REJECTED'
export interface CaptchaProvider {
  verify(input: { action: ChallengeAction; proof: Proof }): Promise<Verdict>
}
