import { describe, it, expect } from 'vitest'
import { canPublish } from '@/libs/settings/publishing'
import { renderMessage } from '@/libs/mail/templates'

const requiredSince = '2026-12-01T00:00:00.000Z'
const graceUntil = '2026-12-15T00:00:00.000Z'
const strict = {
  verification: 'required_write',
  requiredSince,
  graceUntil
} as const
const old = {
  createdAt: new Date(Date.parse(requiredSince) - 1),
  emailVerified: false
}
const before = Date.parse(graceUntil) - 1
describe('publishing eligibility', () => {
  it.each(['off', 'optional'] as const)('keeps %s open', (verification) => {
    const policy = { ...strict, verification }
    expect(canPublish(policy, null)).toBe(true)
    expect(canPublish(policy, old)).toBe(true)
  })
  it('limits grace to previously registered accounts before the deadline', () => {
    expect(canPublish(strict, null, before)).toBe(false)
    expect(canPublish(strict, old, before)).toBe(true)
    expect(
      canPublish(strict, { ...old, createdAt: new Date(requiredSince) }, before)
    ).toBe(false)
    expect(canPublish(strict, old, before + 1)).toBe(false)
    expect(canPublish({ ...strict, graceUntil: null }, old, before)).toBe(false)
    expect(canPublish({ ...strict, requiredSince: null }, old, before)).toBe(
      false
    )
  })
  it('accepts verified accounts without a historical verification timestamp', () => {
    expect(
      canPublish(strict, { ...old, emailVerified: true }, before + 1)
    ).toBe(true)
  })
})
it.each([
  ['zh-CN', '验证邮箱'],
  ['en', 'Verify email']
] as const)('renders a localized verification link in %s', (locale, button) => {
  const url = 'https://example.org/verify-email?a=1&b=2'
  const mail = renderMessage({
    kind: 'verify',
    userId: 'user',
    to: 'to@example.org',
    locale,
    url
  })
  expect(mail.text).toContain(url)
  expect(mail.html).toContain('a=1&amp;b=2')
  expect(mail.html).toContain(button)
  expect(mail.text).toContain('30')
})
