import 'server-only'
import { timingSafeEqual } from 'node:crypto'
import { getAuthoritativeSessionFromCtx } from 'better-auth/api'
import { z } from 'zod'
import { guestCookie, guestSubject } from './subject'
import { env } from '@/env.mjs'
import client from '@/libs/prisma/client'
import { digest, turnstileConfig } from './config'
import { authPolicy, captchaDenied, type Endpoint } from './auth'

export const signupContext = z.strictObject({
  email: z.email().max(254).toLowerCase(),
  name: z.string().trim().min(1).max(64)
})
type Signup = z.infer<typeof signupContext>
export function parsePasskeySignupContext(context?: string | null) {
  if (!context || typeof context !== 'string' || context.length > 2048)
    return null
  try {
    const result = signupContext.safeParse(JSON.parse(context))
    return result.success ? result.data : null
  } catch {
    return null
  }
}
export const ticketName = 'pesto_passkey_signup'
export const ticketOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: new URL(env.NEXT_PUBLIC_APP_URL).protocol === 'https:',
  path: '/api/auth/passkey',
  maxAge: 120
})
type Ticket = {
  id: string
  expires: number
  contextDigest: string
  signature: string
}
function ticketConfig() {
  const config = turnstileConfig()
  if (!config) throw captchaDenied()
  return config
}
function contextDigest(signup: Signup) {
  return digest(
    ticketConfig().bindingKey,
    'signup-context',
    signup.email,
    signup.name
  )
}
function signature(
  subject: string,
  id: string,
  expires: number,
  context: string
) {
  const { bindingKey, generation } = ticketConfig()
  return digest(
    bindingKey,
    'passkey-ticket',
    subject,
    id,
    String(expires),
    context,
    generation
  )
}
function step(ticket: Ticket, phase: string, challenge = '') {
  return digest(
    ticketConfig().bindingKey,
    'passkey-step',
    ticket.signature,
    phase,
    challenge
  )
}
async function advance(
  ticket: Ticket,
  version: number,
  previous: string | null,
  next: string | null
) {
  if (ticket.expires <= Date.now()) throw captchaDenied()
  const { count } = await client.captchaChallenge.updateMany({
    where: {
      id: ticket.id,
      action: 'signup_passkey',
      state: 'consumed',
      policyVersion: version,
      generation: ticketConfig().generation,
      passkeyTicketDigest: previous
    },
    data: {
      passkeyTicketDigest: next,
      // A late solution still gets the full handoff, even if cleanup runs.
      ...(previous === null ? { expiresAt: new Date(Date.now() + 300000) } : {})
    }
  })
  if (count !== 1) throw captchaDenied()
}
export async function signTicket(
  subject: string,
  id: string,
  signup: Signup,
  version: number
) {
  const expires = Date.now() + 120000
  const context = contextDigest(signup)
  const mac = signature(subject, id, expires, context)
  const ticket = { id, expires, contextDigest: context, signature: mac }
  await advance(ticket, version, null, step(ticket, 'issued'))
  return [id, expires, context, mac].join('.')
}
function readTicket(ctx: Endpoint): Ticket {
  const subject = guestSubject(ctx.getCookie(guestCookie))
  const raw = ctx.getCookie(ticketName)
  if (!subject || !raw || raw.length > 256) throw captchaDenied()
  const [id, time, context, mac, ...extra] = raw.split('.')
  if (
    extra.length ||
    !z.uuid().safeParse(id).success ||
    !/^\d{13}$/.test(time) ||
    !/^[a-f0-9]{64}$/.test(context) ||
    !/^[a-f0-9]{64}$/.test(mac)
  )
    throw captchaDenied()
  const expected = signature(subject, id, Number(time), context)
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(mac)))
    throw captchaDenied()
  return { id, expires: Number(time), contextDigest: context, signature: mac }
}
function clientChallenge(encoded: unknown) {
  if (typeof encoded !== 'string' || encoded.length > 16384)
    throw captchaDenied()
  try {
    const { challenge } = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    )
    if (typeof challenge === 'string' && challenge.length > 0) return challenge
  } catch {}
  throw captchaDenied()
}
type Handoff = { ticket: Ticket; version: number }
function handoff(ctx: Endpoint) {
  return (ctx.context as typeof ctx.context & { passkeyHandoff?: Handoff })
    .passkeyHandoff
}
export const optionsPath = '/passkey/generate-register-options'
export const finishPath = '/passkey/verify-registration'
export async function beforeRegistration(ctx: Endpoint) {
  if (await getAuthoritativeSessionFromCtx(ctx)) return
  const version = await authPolicy('signup_passkey')
  if (!version) return
  const ticket = readTicket(ctx)
  if (ctx.path === optionsPath) {
    const signup = parsePasskeySignupContext(ctx.query?.context)
    if (!signup || contextDigest(signup) !== ticket.contextDigest)
      throw captchaDenied()
    await advance(
      ticket,
      version,
      step(ticket, 'issued'),
      step(ticket, 'pending')
    )
  } else {
    // Burn the ticket before WebAuthn verification, even if attestation later fails.
    ctx.setCookie(ticketName, '', { ...ticketOptions(), maxAge: 0 })
    const challenge = clientChallenge(
      ctx.body?.response?.response?.clientDataJSON
    )
    await advance(
      ticket,
      version,
      step(ticket, 'registration', challenge),
      null
    )
  }
  return { context: { context: { passkeyHandoff: { ticket, version } } } }
}
export async function bindRegistration(ctx: Endpoint) {
  const current = handoff(ctx)
  if (!current) return
  const result = (ctx.context as { returned?: { challenge?: unknown } })
    .returned
  if (typeof result?.challenge !== 'string') return
  const { ticket, version } = current
  await advance(
    ticket,
    version,
    step(ticket, 'pending'),
    step(ticket, 'registration', result.challenge)
  )
}
export async function checkRegistrationContext(ctx: Endpoint, signup: Signup) {
  const version = await authPolicy('signup_passkey')
  if (!version) return
  const current = handoff(ctx)
  if (
    !current ||
    current.version !== version ||
    current.ticket.expires <= Date.now() ||
    current.ticket.contextDigest !== contextDigest(signup)
  )
    throw captchaDenied()
}
