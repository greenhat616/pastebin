'use client'
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { authChallengeAction } from '@/actions/auth-captcha'
import type { AuthAction } from '@/libs/captcha/proof'
import type { Proof, PublicChallenge } from '@/libs/captcha/types'
import { CaptchaWidget } from './CaptchaWidget'

type Attempt = {
  action: AuthAction | null
  round: number
  challenge?: PublicChallenge
  proof?: Proof
  error?: boolean
}
export function useAuthCaptcha(action: AuthAction | null) {
  const t = useTranslations('errors')
  const [attempt, setAttempt] = useState<Attempt>({ action, round: 0 })
  const { challenge, proof, error, round } = attempt
  const refresh = () => setAttempt({ action, round: round + 1 })
  if (attempt.action !== action) refresh()
  useEffect(() => {
    if (!action) return
    let active = true
    const fail = () => {
      if (active) setAttempt({ action, round, error: true })
    }
    // Defer issuance until the selected method is mounted, including Strict Mode remounts.
    void Promise.resolve()
      .then(async () => {
        if (!active) return
        const result = await authChallengeAction(action)
        if (!active) return
        if (!result.data) return fail()
        setAttempt({ action, round, challenge: result.data })
      })
      .catch(fail)
    return () => {
      active = false
    }
  }, [action, round])
  const required = !!challenge?.required
  const ready = !!challenge && (!required || !!proof)
  const widget = error ? (
    <button type="button" className="text-sm underline" onClick={refresh}>
      {t('captcha_retry')}
    </button>
  ) : (
    <CaptchaWidget
      challenge={challenge ?? null}
      onProof={(value) => setAttempt({ ...attempt, proof: value })}
      onInvalid={() => setAttempt({ action, round, error: true })}
    />
  )
  return { proof, ready, required, widget, refresh }
}
