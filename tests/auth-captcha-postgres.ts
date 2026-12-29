import {
  randomUUID,
  randomBytes,
  generateKeyPairSync,
  createHash
} from 'node:crypto'
import { createRequire } from 'node:module'
import { vi, expect, type Mock } from 'vitest'
import { auth } from '@/libs/auth'
import db from '@/libs/prisma/client'
import { captchaSchema } from '@/libs/settings/schema'
import { clearLocalSiteSettingsCache } from '@/libs/dal/settings'
import {
  authChallengeAction,
  preparePasskeySignupAction
} from '@/actions/auth-captcha'
import {
  signInWithPasswordAction,
  signUpWithPasswordAction,
  requestPasswordResetAction,
  resetPasswordAction
} from '@/actions/auth'
import { proofHeaders, authAction, type AuthAction } from '@/libs/captcha/proof'
import { guestCookie } from '@/libs/captcha/subject'
import { ticketName } from '@/libs/captcha/passkey'
import type { Proof } from '@/libs/captcha/types'

const origin = 'http://localhost:3000'
const requirePasskey = createRequire(
  createRequire(import.meta.url).resolve('@better-auth/passkey')
)
const { isoCBOR } = requirePasskey('@simplewebauthn/server/helpers') as {
  isoCBOR: { encode: (data: unknown) => Uint8Array }
}

// Simulate the authenticator only. The plugin verifies the registration,
// including challenge, rpId and origin, and persists the new credential.
function registration(challenge: string) {
  const id = randomBytes(32)
  const jwk = generateKeyPairSync('ec', {
    namedCurve: 'P-256'
  }).publicKey.export({ format: 'jwk' })
  const cose = isoCBOR.encode(
    new Map<number, number | Buffer>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, Buffer.from(jwk.x!, 'base64url')],
      [-3, Buffer.from(jwk.y!, 'base64url')]
    ])
  )
  const authData = Buffer.concat([
    createHash('sha256').update('localhost').digest(),
    Buffer.from([0x45]),
    Buffer.alloc(20),
    Buffer.from([0, id.length]),
    id,
    cose
  ])
  const attestationObject = Buffer.from(
    isoCBOR.encode(
      new Map<string, unknown>([
        ['fmt', 'none'],
        ['attStmt', new Map()],
        ['authData', authData]
      ])
    )
  ).toString('base64url')
  const clientDataJSON = Buffer.from(
    JSON.stringify({ challenge, origin, type: 'webauthn.create' })
  ).toString('base64url')
  return {
    createSession: true,
    response: {
      id: id.toString('base64url'),
      rawId: id.toString('base64url'),
      type: 'public-key',
      clientExtensionResults: {},
      response: { attestationObject, clientDataJSON, transports: ['internal'] }
    }
  }
}

type Run = <T>(headers: Headers, call: () => Promise<T>) => Promise<T>
export async function checkAuthCaptcha(
  run: Run,
  member: string,
  memberEmail: string,
  writes: Mock
) {
  const original = await db.siteSetting.findUniqueOrThrow({
    where: { key: 'captcha' }
  })
  const value = captchaSchema.parse(original.value)
  for (const action of authAction.options) value.actions[action] = true
  const email = randomUUID() + '@example.org'
  const password = randomUUID()
  const account = { email, name: 'Tester', password }
  const context = { email: randomUUID() + '@example.org', name: 'Example' }
  const guest = guestCookie + '=' + randomUUID()
  const headers = (cookie = guest, proof?: Proof) =>
    new Headers({ origin, cookie, ...proofHeaders(proof) })
  const endpoint = (
    path: string,
    data?: object,
    cookie = guest,
    proof?: Proof
  ) => {
    const h = headers(cookie, proof)
    if (data) h.set('content-type', 'application/json')
    return auth.handler(
      new Request(origin + '/api/auth/' + path, {
        headers: h,
        method: data ? 'POST' : 'GET',
        body: data ? JSON.stringify(data) : undefined
      })
    )
  }
  let calls = 0
  let expected: Record<string, string> = {}
  vi.stubGlobal('fetch', async (url: string) => {
    if (!url.endsWith('/siteverify')) throw Error('Unexpected provider request')
    calls++
    return Response.json({
      success: true,
      hostname: 'example.org',
      ...expected
    })
  })
  async function issue(action: AuthAction, cookie = guest) {
    const res = await run(headers(cookie), () => authChallengeAction(action))
    if (!res.data?.required) throw Error('Expected challenge for ' + action)
    expected = { action, cdata: res.data.id }
    return { challengeId: res.data.id, token: randomUUID() }
  }
  const started = new Date()
  try {
    await db.siteSetting.update({
      where: { key: 'captcha' },
      data: { value, version: { increment: 1 } }
    })
    clearLocalSiteSettingsCache()
    const routes: [string, object, string?][] = [
      ['sign-up/email', account],
      ['sign-in/email', { email, password }],
      ['request-password-reset', { email }],
      ['reset-password', { token: randomUUID(), newPassword: password }],
      ['send-verification-email', { email: memberEmail }, member]
    ]
    for (const [path, body, cookie] of routes) {
      const res = await endpoint(path, body, cookie)
      expect(res.status, path).toBe(403)
      expect((await res.json()).code).toBe('CAPTCHA_REQUIRED')
    }
    const other = await endpoint('request-password-reset', {
      email: memberEmail
    })
    expect(other.status).toBe(403)
    expect((await other.json()).code).toBe('CAPTCHA_REQUIRED')
    const missing = await run(headers(), () =>
      signUpWithPasswordAction({
        email,
        nickname: 'Tester',
        password,
        password_confirmation: password
      })
    )
    expect(missing.serverError?.message).toBe('errors.captcha_required')
    const newUser = await issue('signup_password')
    expect(
      (await endpoint('sign-up/email', account, guest, newUser)).status
    ).toBe(200)
    expect(
      (await endpoint('sign-up/email', account, guest, newUser)).status
    ).toBe(403)
    expect(calls).toBe(1)
    const login = await issue('login_password')
    const spoofed = await run(headers(guest, login), () =>
      signInWithPasswordAction({ email, password })
    )
    expect(spoofed.serverError?.message).toBe('errors.captcha_required')
    expect(calls).toBe(1)
    const wrong = await run(headers(), () =>
      signInWithPasswordAction({
        email,
        password: randomUUID(),
        captcha: login
      })
    )
    expect(wrong.serverError?.code).toBe('INVALID_CREDENTIALS')
    expect(
      (await endpoint('sign-in/email', { email, password }, guest, login))
        .status
    ).toBe(403)
    expect(calls).toBe(2)
    const repeat = await issue('login_password', member)
    const fresh = await endpoint(
      'sign-in/email',
      { email, password },
      member,
      repeat
    )
    expect(fresh.status).toBe(200)
    expect(calls).toBe(3)
    const reset = await issue('reset_request')
    expect(
      (
        await run(headers(), () =>
          requestPasswordResetAction({ email, captcha: reset })
        )
      ).data?.requested
    ).toBe(true)
    expect(
      (
        await run(headers(), () =>
          requestPasswordResetAction({ email, captcha: reset })
        )
      ).serverError?.message
    ).toBe('errors.captcha_required')
    expect(calls).toBe(4)
    const complete = await issue('reset_complete')
    const invalid = await run(headers(), () =>
      resetPasswordAction({
        token: randomUUID(),
        password,
        password_confirmation: password,
        captcha: complete
      })
    )
    expect(invalid.serverError?.message).toBe(
      'auth.reset_password.form.feedback.token.invalid'
    )
    const resend = await issue('verify_resend', member)
    const disabled = await endpoint(
      'send-verification-email',
      { email: memberEmail },
      member,
      resend
    )
    expect((await disabled.json()).code).toBe('MAIL_UNAVAILABLE')
    expect(calls).toBe(6)

    const getOptions = (signup: typeof context, cookie = guest) =>
      endpoint(
        'passkey/generate-register-options?context=' +
          encodeURIComponent(JSON.stringify(signup)),
        undefined,
        cookie
      )
    const before = await db.verification.count()
    for (const item of [context, { ...context, email }]) {
      expect((await getOptions(item)).status).toBe(403)
    }
    expect(await db.verification.count()).toBe(before)
    expect(
      (await endpoint('passkey/generate-authenticate-options')).status
    ).toBe(200)
    const optionsForMember = await endpoint(
      'passkey/generate-register-options',
      undefined,
      member
    )
    expect(optionsForMember.status).toBe(200)
    const memberBinding = registration(
      (await optionsForMember.json()).challenge
    )
    const memberWebAuthn = optionsForMember.headers
      .getSetCookie()
      .map((raw) => raw.split(';')[0])
      .join('; ')
    const bindingResponse = await endpoint(
      'passkey/verify-registration',
      { ...memberBinding, createSession: false },
      member + '; ' + memberWebAuthn
    )
    expect(bindingResponse.status).toBe(200)
    expect(
      await db.passkey.count({ where: { user: { email: memberEmail } } })
    ).toBe(1)
    const social = await endpoint('sign-in/social', {
      provider: 'github',
      callbackURL: origin
    })
    expect(social.status).toBe(200)
    expect(new URL((await social.json()).url).hostname).toBe('github.com')
    expect(calls).toBe(6)

    const challenge = await issue('signup_passkey')
    const prepare = () =>
      run(headers(), () =>
        preparePasskeySignupAction({ ...context, captcha: challenge })
      )
    expect((await prepare()).data?.ready).toBe(true)
    expect((await prepare()).serverError?.code).toBe('VALIDATION_FAILED')
    const saved = writes.mock.calls.find((x) => x[0] === ticketName)
    if (!saved) throw Error('No signup ticket')
    expect(saved[2]).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: '/api/auth/passkey',
      maxAge: 120
    })
    const withTicket = guest + '; ' + ticketName + '=' + saved[1]
    expect(
      (await getOptions({ ...context, name: 'Other' }, withTicket)).status
    ).toBe(403)
    expect((await getOptions(context, withTicket + '0')).status).toBe(403)
    const foreign = withTicket.replace(guest, guestCookie + '=' + randomUUID())
    expect((await getOptions(context, foreign)).status).toBe(403)
    const options = await getOptions(context, withTicket)
    expect(options.status).toBe(200)
    expect((await getOptions(context, withTicket)).status).toBe(403)
    const ceremony = options.headers
      .getSetCookie()
      .map((raw) => raw.split(';')[0])
      .join('; ')
    const payload = registration((await options.json()).challenge)
    const finish = (cookie: string) =>
      endpoint('passkey/verify-registration', payload, cookie)
    expect((await finish(guest + '; ' + ceremony)).status).toBe(403)
    const bound = withTicket + '; ' + ceremony
    expect(
      (
        await endpoint(
          'passkey/verify-registration',
          registration(randomUUID()),
          bound
        )
      ).status
    ).toBe(403)
    const completed = await finish(bound)
    expect(completed.status).toBe(200)
    expect(
      completed.headers
        .getSetCookie()
        .some(
          (raw) =>
            raw.startsWith(ticketName + '=') &&
            raw.toLowerCase().includes('max-age=0')
        )
    ).toBe(true)
    expect((await finish(bound)).status).toBe(403)
    expect(calls).toBe(7)
    expect(
      await db.passkey.count({ where: { user: { email: context.email } } })
    ).toBe(1)
    // A fresh login challenge cannot be consumed from another browser.
    const cross = await issue('login_password')
    expect(
      (
        await endpoint(
          'sign-in/email',
          { email, password },
          guestCookie + '=' + randomUUID(),
          cross
        )
      ).status
    ).toBe(403)
    expect(calls).toBe(7)
    // The options GET must check expiry itself even if a client kept the cookie.
    const expiring = await issue('signup_passkey')
    const expires = await run(headers(), () =>
      preparePasskeySignupAction({ ...context, captcha: expiring })
    )
    expect(expires.data?.ready).toBe(true)
    const latest = writes.mock.calls.filter((x) => x[0] === ticketName).at(-1)!
    const later = Date.now() + 121000
    const now = vi.spyOn(Date, 'now').mockReturnValue(later)
    try {
      expect(
        (await getOptions(context, guest + '; ' + ticketName + '=' + latest[1]))
          .status
      ).toBe(403)
    } finally {
      now.mockRestore()
    }
  } finally {
    vi.unstubAllGlobals()
    await db.passkey.deleteMany({ where: { user: { email: memberEmail } } })
    await db.verification.deleteMany({ where: { createdAt: { gte: started } } })
    await db.user.deleteMany({
      where: { email: { in: [email, context.email] } }
    })
    await db.captchaChallenge.deleteMany({
      where: { action: { in: authAction.options } }
    })
    await db.actionRateBucket.deleteMany({ where: { scope: 'captcha.issue' } })
    await db.siteSetting.update({
      where: { key: 'captcha' },
      data: {
        value: original.value!,
        version: original.version,
        updatedAt: original.updatedAt,
        updatedBy: original.updatedBy
      }
    })
    clearLocalSiteSettingsCache()
  }
}
