'use client'
import { useEffect, useEffectEvent, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { Proof, PublicChallenge } from '@/libs/captcha/types'
import { CaptchaWidget } from './CaptchaWidget'

type Attempt = {
  action: string | null
  round: number
  challenge?: PublicChallenge
  proof?: Proof
  error?: boolean
  message?: string
}
export function useCaptchaAttempt(
  action: string | null,
  request: () => Promise<{
    data?: PublicChallenge
    serverError?: { message: string }
  }>
) {
  const issue = useEffectEvent(request)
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
        const result = await issue()
        if (!active) return
        if (!result.data)
          return setAttempt({
            action,
            round,
            error: true,
            message: result.serverError?.message
          })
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
    <div role="status">
      {attempt.message && <p>{attempt.message}</p>}
      <button type="button" className="text-sm underline" onClick={refresh}>
        {t('captcha_retry')}
      </button>
    </div>
  ) : (
    <CaptchaWidget
      challenge={challenge ?? null}
      onProof={(value) => setAttempt({ ...attempt, proof: value })}
      onInvalid={() => setAttempt({ action, round, error: true })}
    />
  )
  return { proof, ready, required, widget, refresh }
}
