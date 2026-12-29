import { randomUUID } from 'node:crypto'
import { beforeEach, expect, it, vi } from 'vitest'
import { forcedActions, turnstileConfig } from '@/libs/captcha/config'
import { requiresCaptcha } from '@/libs/captcha/policy'
import { captchaAction, captchaSchema } from '@/libs/settings/schema'
import { Role } from '@/enums/user'

const { env } = vi.hoisted(() => ({ env: {} as Record<string, string> }))
vi.mock('server-only', () => ({}))
vi.mock('@/env.mjs', () => ({ env }))
beforeEach(() => {
  for (const key of Object.keys(env)) delete env[key]
  Object.assign(env, {
    CAPTCHA_PROVIDER: 'turnstile',
    CAPTCHA_ALLOWED_HOSTS: 'example.org,app.example.org',
    TURNSTILE_SITE_KEY: randomUUID(),
    TURNSTILE_SECRET_KEY: randomUUID(),
    BETTER_AUTH_SECRET: randomUUID()
  })
})
it('separates rate and binding keys and changes generation on rotation or host change', () => {
  const first = turnstileConfig()!
  expect(first.bindingKey.equals(first.rateKey)).toBe(false)
  env.CAPTCHA_ALLOWED_HOSTS = 'app.example.org,example.org'
  expect(turnstileConfig()?.generation === first.generation).toBe(true)
  env.CAPTCHA_ALLOWED_HOSTS = 'app.example.org'
  expect(turnstileConfig()?.generation === first.generation).toBe(false)
  env.CAPTCHA_ALLOWED_HOSTS = 'example.org,app.example.org'
  env.TURNSTILE_SECRET_KEY = randomUUID()
  expect(turnstileConfig()?.generation === first.generation).toBe(false)
  delete env.BETTER_AUTH_SECRET
  expect(!!turnstileConfig()).toBe(false)
  env.CAPTCHA_BINDING_SECRET = randomUUID()
  env.CAPTCHA_RATE_SECRET = randomUUID()
  expect(!!turnstileConfig()).toBe(true)
})
it.each([
  '',
  '*',
  '*.example.org',
  'https://example.org',
  'example.org:443',
  'example.org/'
])('requires precise hosts (%s)', (hosts) => {
  env.CAPTCHA_ALLOWED_HOSTS = hosts
  expect(!!turnstileConfig()).toBe(false)
})
it('rejects disabled or production dummy providers', () => {
  env.CAPTCHA_PROVIDER = 'none'
  expect(!!turnstileConfig()).toBe(false)
  env.CAPTCHA_PROVIDER = 'turnstile'
  env.NODE_ENV = 'production'
  env.TURNSTILE_SITE_KEY = '1x' + '0'.repeat(12)
  expect(!!turnstileConfig()).toBe(false)
})
it('keeps exemptions off auth and anonymous actions and respects forced checks', () => {
  const policy = captchaSchema.parse({
    actions: Object.fromEntries(captchaAction.options.map((a) => [a, true])),
    exemptVerified: ['comment_reply'],
    exemptAdmin: ['snippet_member']
  })
  expect(captchaAction.options).toHaveLength(13)
  expect(
    captchaSchema.safeParse({ ...policy, exemptAdmin: ['login_password'] })
      .success
  ).toBe(false)
  const actor = { role: Role.Admin, emailVerified: true }
  expect(
    requiresCaptcha(policy, 'login_password', forcedActions(), actor)
  ).toBe(true)
  expect(requiresCaptcha(policy, 'snippet_guest', forcedActions(), actor)).toBe(
    true
  )
  expect(requiresCaptcha(policy, 'comment_reply', forcedActions(), actor)).toBe(
    false
  )
  env.CAPTCHA_REQUIRED_ACTIONS = 'comment_reply,snippet_member'
  policy.actions.snippet_member = false
  expect(requiresCaptcha(policy, 'comment_reply', forcedActions(), actor)).toBe(
    true
  )
  expect(
    requiresCaptcha(policy, 'snippet_member', forcedActions(), actor)
  ).toBe(true)
})
