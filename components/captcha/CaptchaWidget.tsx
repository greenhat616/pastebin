'use client'
import { useEffect, useEffectEvent, useRef } from 'react'
import type { Challenge, PublicChallenge, Proof } from '@/libs/captcha/types'

type Turnstile = {
  render: (node: HTMLElement, options: Record<string, unknown>) => string
  remove: (id: string) => void
}
type Browser = Window & { turnstile?: Turnstile }
let loading: Promise<Turnstile> | undefined
function load() {
  const browser = window as Browser
  if (browser.turnstile) return Promise.resolve(browser.turnstile)
  if (loading) return loading
  loading = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      clearTimeout(timer)
      script.remove()
      loading = undefined
      reject(new Error('Turnstile unavailable'))
    }
    const timer = setTimeout(fail, 12000)
    script.src =
      'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    script.onerror = fail
    script.onload = () => {
      clearTimeout(timer)
      if (browser.turnstile) resolve(browser.turnstile)
      else fail()
    }
    document.head.appendChild(script)
  })
  return loading
}

type Handlers = { onProof: (proof: Proof) => void; onInvalid: () => void }
export function CaptchaWidget({
  challenge,
  ...handlers
}: Handlers & { challenge: PublicChallenge | null }) {
  if (!challenge?.required) return null
  return (
    <TurnstileWidget key={challenge.id} challenge={challenge} {...handlers} />
  )
}
function TurnstileWidget({
  challenge,
  onProof,
  onInvalid
}: Handlers & { challenge: Challenge }) {
  const ref = useRef<HTMLDivElement>(null)
  const receive = useEffectEvent(onProof)
  const invalidate = useEffectEvent(onInvalid)
  const { id, siteKey, expiresAt, action } = challenge
  useEffect(() => {
    let active = true
    let widget: string | undefined
    let api: Turnstile | undefined
    function fail() {
      if (!active) return
      active = false
      invalidate()
    }
    const lifetime = expiresAt - Date.now()
    if (lifetime <= 0) {
      fail()
      return
    }
    const timer = setTimeout(fail, lifetime)
    load()
      .then((turnstile) => {
        if (!active || !ref.current) return
        api = turnstile
        widget = api.render(ref.current, {
          sitekey: siteKey,
          action,
          cData: id,
          'response-field': false,
          retry: 'never',
          'refresh-expired': 'never',
          callback: (token: string) => {
            if (active && Date.now() < expiresAt)
              receive({ token, challengeId: id })
            else fail()
          },
          'error-callback': fail,
          'timeout-callback': fail,
          'expired-callback': fail
        })
      })
      .catch(fail)
    return () => {
      active = false
      clearTimeout(timer)
      if (widget !== undefined) api?.remove(widget)
    }
  }, [id, siteKey, expiresAt, action])
  return <div ref={ref} />
}
