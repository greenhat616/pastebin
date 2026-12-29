import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseSender, formatSender } from '@/libs/mail/address'
import { mailConfig, healthCheck } from '@/libs/mail/config'
import { prepareRequest, provider } from '@/libs/mail/providers'
import { sendPasswordResetEmail } from '@/libs/auth/email'
import { dispatchMail } from '@/libs/mail/dispatch'

const { env, read, find, fetcher } = vi.hoisted(() => ({
  env: {} as Record<string, string>,
  read: vi.fn(),
  find: vi.fn(),
  fetcher: vi.fn()
}))
vi.mock('server-only', () => ({}))
vi.mock('@/env.mjs', () => ({ env }))
vi.mock('@/libs/dal/settings', () => ({ readSettingFromPrimary: read }))
vi.mock('@/libs/prisma/client', () => ({
  default: { user: { findFirst: find } }
}))

const now = new Date('2026-03-01T12:34:56Z')
const nonce = '00000000-0000-4000-8000-000000000001'
const message = {
  subject: 'Test 重置',
  text: 'Hello +',
  html: '<p>Hi & 你好</p>',
  to: 'to@example.org'
}
const reset = {
  kind: 'reset',
  userId: 'user',
  to: message.to,
  locale: 'en',
  url: 'https://example.org/reset'
} as const
function request() {
  const config = mailConfig()
  if (config.id === 'none' || config.id === 'log') throw Error('HTTP required')
  return prepareRequest(config, message, nonce, now)
}

beforeEach(() => {
  vi.resetAllMocks()
  for (const key of Object.keys(env)) delete env[key]
  Object.assign(env, {
    EMAIL_FROM: '青酱 <from@example.org>',
    NODE_ENV: 'test',
    RESEND_API_KEY: 'fixture-material',
    SES_REGION: 'us-east-1',
    SES_ACCESS_KEY_ID: 'fixture-id',
    SES_SECRET_ACCESS_KEY: 'fixture-material',
    SES_SESSION_TOKEN: 'fixture-session',
    ALIYUN_DM_REGION: 'ap-southeast-1',
    ALIYUN_DM_ACCESS_KEY_ID: 'fixture-id',
    ALIYUN_DM_ACCESS_KEY_SECRET: 'fixture-material',
    ALIYUN_DM_SECURITY_TOKEN: 'fixture-session',
    MAILGUN_DOMAIN: 'mg.example.org',
    MAILGUN_API_KEY: 'fixture-material'
  })
  read.mockResolvedValue({ value: { enabled: true, passwordReset: true } })
  find.mockResolvedValue({ id: 'user' })
  vi.stubGlobal('fetch', fetcher)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('transactional mail', () => {
  it('parses one RFC 5322 mailbox and safely quotes the display name', () => {
    expect(parseSender('a@example.org')).toEqual({
      address: 'a@example.org',
      name: ''
    })
    expect(parseSender('"Pesto, Inc." <a@example.org>')?.name).toBe(
      'Pesto, Inc.'
    )
    const long = formatSender(
      { name: '青'.repeat(60), address: 'a@example.org' },
      true
    )
    expect(long.split(' ').every((part) => part.length <= 75)).toBe(true)
  })
  it.each([
    'bad',
    'a@example.org,b@example.org',
    'A <a@example.org>;b@example.org',
    'a@example.org\r\nBcc: target@example.org',
    'Bcc: a@example.org',
    'a@example.org <b@example.org>'
  ])('rejects unsafe sender %s', (value) => {
    expect(parseSender(value)).toBeNull()
  })

  // Independently generated using Python hashlib, hmac and urlencode.
  it('signs ACS3 with the exact form bytes, an empty query and the temporary credential header', () => {
    env.MAIL_PROVIDER = 'aliyun'
    const { headers, body, url } = request()
    expect(url).toBe('https://dm.ap-southeast-1.aliyuncs.com/')
    expect(Object.fromEntries(new URLSearchParams(body))).toMatchObject({
      AccountName: 'from@example.org',
      FromAlias: '青酱',
      Subject: message.subject
    })
    expect(headers['x-acs-version']).toBe('2017-06-22')
    expect(headers['x-acs-content-sha256']).toBe(
      '6bf6ef81edce01f9f06381120f662c6e43533957dec9c9783b74f8c879ee2639'
    )
    expect(headers.authorization).toContain('x-acs-security-token;')
    expect(headers.authorization).toContain(
      'Signature=4d7ca235b2c69e034c79a9fb4b5bbb50e819e7ff5e990f1cce6d4e564ca77157'
    )
    env.ALIYUN_DM_REGION = 'cn-hangzhou'
    expect(request().headers['x-acs-version']).toBe('2015-11-23')
    env.ALIYUN_DM_REGION = 'unsupported'
    expect(healthCheck().ready).toBe(false)
  })
  it('signs SES v2 with ses scope, an RFC 2047 name and session token', () => {
    env.MAIL_PROVIDER = 'ses'
    const { url, headers, body } = request()
    expect(url).toBe(
      'https://email.us-east-1.amazonaws.com/v2/email/outbound-emails'
    )
    expect(JSON.parse(body).FromEmailAddress).toMatch(/^=\?UTF-8\?B\?/)
    expect(createHash('sha256').update(body).digest('hex')).toBe(
      '41e3d630844eff8c4be71440ed8dc371ba7e803c0c7ea438b914148013319a34'
    )
    expect(headers.authorization).toContain(
      '/20260301/us-east-1/ses/aws4_request'
    )
    expect(headers.authorization).toContain('x-amz-security-token')
    expect(headers.authorization).toContain(
      'Signature=5005627817a3c55ad9cb9b3ab0aacdff9ac815d94223f1e496cd5c4fafe887c8'
    )
  })
  it('keeps mailgun tracking off and restricts the domain', () => {
    env.MAIL_PROVIDER = 'mailgun'
    env.MAILGUN_REGION = 'eu'
    const { url, body } = request()
    expect(url).toBe('https://api.eu.mailgun.net/v3/mg.example.org/messages')
    expect(body).toBe(request().body)
    expect(Object.fromEntries(new URLSearchParams(body))).toMatchObject({
      'o:tracking': 'no',
      'o:tracking-opens': 'no',
      'o:tracking-clicks': 'no',
      text: message.text
    })
    for (const domain of [
      'example.org/../send',
      'example.org?other',
      'bad..org',
      'mg.example.org#',
      'bad%2f.site'
    ]) {
      env.MAILGUN_DOMAIN = domain
      expect(healthCheck().ready).toBe(false)
    }
  })
  it('binds each Resend idempotency key to a single attempt and rechecks primary settings', async () => {
    fetcher.mockImplementation(async () => Response.json({ id: 'accepted' }))
    const a = await dispatchMail(reset)
    const b = await dispatchMail(reset)
    expect(a.code).toBe('ACCEPTED')
    expect(a.requestId).not.toBe(b.requestId)
    expect(fetcher).toHaveBeenNthCalledWith(
      1,
      'https://api.resend.com/emails',
      expect.objectContaining({
        headers: expect.objectContaining({ 'idempotency-key': a.requestId }),
        method: 'POST',
        cache: 'no-store',
        redirect: 'error'
      })
    )
    expect(fetcher.mock.calls[1][1].headers['idempotency-key']).toBe(
      b.requestId
    )
    read.mockResolvedValueOnce({
      value: { enabled: false, passwordReset: true }
    })
    expect((await dispatchMail(reset)).code).toBe('DISABLED')
    read.mockResolvedValueOnce({
      value: { enabled: true, passwordReset: false }
    })
    expect((await dispatchMail(reset)).code).toBe('DISABLED')
    expect(read).toHaveBeenCalledTimes(4)
    env.MAIL_FORCE_OFF = 'true'
    expect((await dispatchMail(reset)).code).toBe('DISABLED')
    expect(read).toHaveBeenCalledTimes(4)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
  it('never sends to malformed recipients or falls back to another driver', async () => {
    expect(
      (await dispatchMail({ ...reset, to: 'a@example.org,b@example.org' })).code
    ).toBe('RECIPIENT')
    env.MAIL_PROVIDER = 'none'
    expect((await dispatchMail(reset)).code).toBe('DISABLED')
    env.MAIL_PROVIDER = 'log'
    env.NODE_ENV = 'production'
    expect((await dispatchMail(reset)).code).toBe('CONFIG')
    env.MAIL_PROVIDER = 'ses'
    delete env.SES_REGION
    expect((await dispatchMail(reset)).code).toBe('CONFIG')
    expect(fetcher).not.toHaveBeenCalled()
  })
  it.each([
    ['reset', 2500],
    ['test', 3000]
  ] as const)('aborts %s requests even if fetch hangs', async (kind, ms) => {
    vi.useFakeTimers()
    fetcher.mockImplementation(() => new Promise(() => {}))
    const receipt = dispatchMail({ ...reset, kind })
    await vi.advanceTimersByTimeAsync(ms)
    expect((await receipt).code).toBe('TIMEOUT')
    expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true)
  })
  it('rejects a non-HTTPS production callback even with a secure auth origin', async () => {
    Object.assign(env, {
      NODE_ENV: 'production',
      BETTER_AUTH_URL: 'https://accounts.example.org',
      NEXT_PUBLIC_APP_URL: 'http://example.org'
    })
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await sendPasswordResetEmail({
        user: { id: 'user', email: message.to },
        url: 'https://accounts.example.org/api/auth/reset-password/test'
      })
      expect(log).toHaveBeenCalledWith('[mail] invalid reset origin')
      expect(find).not.toHaveBeenCalled()
      expect(fetcher).not.toHaveBeenCalled()
    } finally {
      log.mockRestore()
    }
  })

  it('drops raw failures and oversized acknowledgements', async () => {
    const send = () =>
      provider.send(message, nonce, new AbortController().signal)
    fetcher.mockResolvedValueOnce(new Response('sensitive', { status: 403 }))
    expect(await send()).toBe('UNAUTHORIZED')
    fetcher.mockResolvedValueOnce(Response.json({ id: 'x'.repeat(17000) }))
    expect(await send()).toBe('INVALID_RESPONSE')
    fetcher.mockRejectedValueOnce(new Error('sensitive'))
    expect(await send()).toBe('NETWORK')
  })
})

it('stops verification at the final primary check after the policy changes', async () => {
  read.mockResolvedValue({ value: { enabled: true, verification: 'off' } })
  expect((await dispatchMail({ ...reset, kind: 'verify' })).code).toBe(
    'DISABLED'
  )
  expect(fetcher).not.toHaveBeenCalled()
})
