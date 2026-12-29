import 'server-only'
import { createHmac, hkdfSync } from 'node:crypto'
import { env } from '@/env.mjs'
import { captchaAction, type CaptchaAction } from '@/libs/settings/schema'

function key(purpose: string, override?: string) {
  const material = override ?? env.BETTER_AUTH_SECRET ?? env.NEXTAUTH_SECRET
  if (!material || (override && Buffer.byteLength(override) < 32)) return null
  return Buffer.from(
    hkdfSync('sha256', material, 'pesto:captcha:v1', purpose, 32)
  )
}
export function digest(key: Buffer, ...parts: string[]) {
  return createHmac('sha256', key).update(JSON.stringify(parts)).digest('hex')
}
function list(value?: string) {
  return [
    ...new Set(
      value
        ?.split(',')
        .map((item) => item.trim())
        .filter(Boolean) ?? []
    )
  ].sort()
}
export function forcedActions(): CaptchaAction[] {
  return list(env.CAPTCHA_REQUIRED_ACTIONS).map((action) =>
    captchaAction.parse(action)
  )
}
function validHost(value: string) {
  return (
    value.length <= 253 &&
    value
      .split('.')
      .every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
  )
}
export function turnstileConfig() {
  if (env.CAPTCHA_PROVIDER !== 'turnstile') return null
  const siteKey = env.TURNSTILE_SITE_KEY
  const secret = env.TURNSTILE_SECRET_KEY
  const hosts = list(env.CAPTCHA_ALLOWED_HOSTS?.toLowerCase())
  const bindingKey = key('binding', env.CAPTCHA_BINDING_SECRET)
  const rateKey = key('rate', env.CAPTCHA_RATE_SECRET)
  if (
    !siteKey ||
    !secret ||
    /\s/.test(siteKey + secret) ||
    !hosts.length ||
    !hosts.every(validHost) ||
    !bindingKey ||
    !rateKey
  )
    return null
  if (
    env.NODE_ENV === 'production' &&
    [siteKey, secret].some((s) => /^[1-9]x0{10}/.test(s))
  )
    return null
  const generation = digest(
    bindingKey,
    'turnstile',
    siteKey,
    secret,
    JSON.stringify(hosts),
    JSON.stringify(forcedActions())
  )
  return { siteKey, secret, hosts, generation, bindingKey, rateKey }
}
export type TurnstileConfig = NonNullable<ReturnType<typeof turnstileConfig>>
