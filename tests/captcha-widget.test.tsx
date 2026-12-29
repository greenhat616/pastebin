// @vitest-environment jsdom
import { render, act, cleanup } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CaptchaWidget } from '@/components/captcha/CaptchaWidget'
import { requiresCaptcha } from '@/libs/captcha/policy'
import { captchaAction, type CaptchaPolicy } from '@/libs/settings/schema'
import { Role } from '@/enums/user'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document
    .querySelectorAll('script[src*="challenges.cloudflare.com"]')
    .forEach((el) => el.remove())
})
const handlers = { onProof: vi.fn(), onInvalid: vi.fn() }
const make = () =>
  ({
    required: true,
    provider: 'turnstile',
    siteKey: crypto.randomUUID(),
    action: 'admin_test',
    id: crypto.randomUUID(),
    expiresAt: Date.now() + 100000
  }) as const

it('does not load scripts, create frames or fetch anything on disabled and exempt pages', () => {
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  const policy: CaptchaPolicy = {
    actions: Object.fromEntries(
      captchaAction.options.map((a) => [a, false])
    ) as CaptchaPolicy['actions'],
    exemptVerified: ['snippet_member'],
    exemptAdmin: ['comment_reply']
  }
  const view = render(<CaptchaWidget {...handlers} challenge={null} />)
  function page(required: boolean) {
    view.rerender(
      <CaptchaWidget
        {...handlers}
        challenge={required ? make() : { required: false }}
      />
    )
    expect(
      document.querySelector(
        'script[src*="cloudflare.com"],iframe,link[href*="cloudflare.com"]'
      )
    ).toBeNull()
  }
  for (const action of captchaAction.options)
    page(requiresCaptcha(policy, action, []))
  policy.actions.snippet_member = policy.actions.comment_reply = true
  page(
    requiresCaptcha(policy, 'snippet_member', [], {
      role: Role.User,
      emailVerified: true
    })
  )
  page(
    requiresCaptcha(policy, 'comment_reply', [], {
      role: Role.Admin,
      emailVerified: false
    })
  )
  expect(fetcher).not.toHaveBeenCalled()
})

it('loads one explicit script for multiple challenges, retries errors and removes widgets on unmount', async () => {
  const challenge = make()
  const view = render(<CaptchaWidget {...handlers} challenge={challenge} />)
  const selector =
    'script[src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"]'
  const tag = document.querySelector(selector)!
  expect(tag).not.toBeNull()
  await act(async () => {
    tag.dispatchEvent(new Event('error'))
  })
  expect(handlers.onInvalid).toHaveBeenCalledTimes(1)
  const first = make()
  const second = make()
  view.rerender(
    <>
      <CaptchaWidget {...handlers} challenge={first} />
      <CaptchaWidget {...handlers} challenge={second} />
    </>
  )
  expect(document.querySelectorAll(selector)).toHaveLength(1)
  const api = {
    render: vi.fn(
      (
        _node: HTMLElement,
        options: { cData: string; callback: (token: string) => void }
      ) => options.cData
    ),
    remove: vi.fn()
  }
  vi.stubGlobal('turnstile', api)
  await act(async () => {
    document.querySelector(selector)!.dispatchEvent(new Event('load'))
  })
  expect(api.render).toHaveBeenCalledTimes(2)
  const options = api.render.mock.calls[0][1]
  expect(options).toMatchObject({
    action: 'admin_test',
    cData: first.id,
    'response-field': false
  })
  options.callback(crypto.randomUUID())
  expect(handlers.onProof).toHaveBeenCalledTimes(1)
  view.unmount()
  expect(api.remove).toHaveBeenCalledTimes(2)
  options.callback(crypto.randomUUID())
  expect(handlers.onProof).toHaveBeenCalledTimes(1)
})
