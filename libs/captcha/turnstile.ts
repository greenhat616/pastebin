import 'server-only'
import type { CaptchaProvider, Verdict } from './types'
import type { TurnstileConfig } from './config'

export function turnstile({ secret, hosts }: TurnstileConfig): CaptchaProvider {
  return {
    async verify({ action, proof }) {
      const controller = new AbortController()
      let timer: ReturnType<typeof setTimeout> | undefined
      const timeout = new Promise<Verdict>((resolve) => {
        timer = setTimeout(() => {
          resolve('TIMEOUT')
          controller.abort()
        }, 2500)
      })
      async function check(): Promise<Verdict> {
        const response = await fetch(
          'https://challenges.cloudflare.com/turnstile/v0/siteverify',
          {
            method: 'POST',
            redirect: 'error',
            cache: 'no-store',
            signal: controller.signal,
            body: new URLSearchParams({ secret, response: proof.token })
          }
        )
        if (!response.ok) return 'UNAVAILABLE'
        const result = await response.json()
        return result?.success === true &&
          hosts.includes(result.hostname) &&
          result.action === action &&
          result.cdata === proof.challengeId
          ? 'PASSED'
          : 'INVALID'
      }
      try {
        return await Promise.race([check(), timeout])
      } catch {
        return 'UNAVAILABLE'
      } finally {
        clearTimeout(timer)
      }
    }
  }
}
