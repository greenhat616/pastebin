import 'server-only'
import { randomInt } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { getLocale } from 'next-intl/server'
import { resolveLocaleFromAcceptLanguage } from '@/libs/locale'
import { env } from '@/env.mjs'
import { getSiteSettings, readSettingFromPrimary } from '@/libs/dal/settings'
import {
  healthCheck,
  providerId,
  verificationAvailable
} from '@/libs/mail/config'
import { dispatchMail } from '@/libs/mail/dispatch'
import { takeQuota, takeVerificationCooldown } from '@/libs/mail/limits'
import client, { appTable } from '@/libs/prisma/client'

export const neutralReset = {
  status: true,
  message:
    'If this email exists in our system, check your email for the reset link'
}

// Cover the full synchronous mail timeout on both real and dummy lookups.
// A 500ms floor alone would reveal accounts whenever the provider is slow.
export const resetDeadline = () => Date.now() + 2500 + randomInt(500, 601)

export async function waitForReset(deadline: number) {
  const remaining = deadline - Date.now()
  if (remaining > 0) await delay(remaining)
}

export async function allowReset(email: unknown) {
  if (
    typeof email !== 'string' ||
    !email.trim() ||
    email.length > 254 ||
    env.MAIL_FORCE_OFF === 'true'
  )
    return false
  if (
    !healthCheck().ready &&
    !(providerId() === 'log' && env.NODE_ENV !== 'production')
  )
    return false
  try {
    const {
      mail: { value }
    } = await getSiteSettings()
    if (!value.enabled || !value.passwordReset) return false
    return await takeQuota(
      client,
      'reset.address',
      email.trim().toLowerCase(),
      value.limits.resetPerAddressHour
    )
  } catch {
    return false
  }
}

type AuthMail = { user: { id: string; email: string }; url: string }

async function sendAuthMail(
  kind: 'reset' | 'verify',
  input: AuthMail,
  request?: Request
) {
  const url = new URL(input.url)
  const base = new URL(
    env.BETTER_AUTH_URL ?? env.NEXTAUTH_URL ?? env.NEXT_PUBLIC_APP_URL
  )
  const callback = new URL(
    kind === 'verify' ? '/dashboard/settings' : '/auth/password/reset',
    env.NEXT_PUBLIC_APP_URL
  )
  if (
    url.origin !== base.origin ||
    (env.NODE_ENV === 'production' &&
      (url.protocol !== 'https:' || callback.protocol !== 'https:'))
  ) {
    console.warn('[mail] invalid ' + kind + ' origin')
    return
  }
  url.searchParams.set('callbackURL', callback.href)
  const locale = await getLocale().catch(() =>
    resolveLocaleFromAcceptLanguage(request?.headers.get('accept-language'))
  )
  return dispatchMail({
    kind,
    to: input.user.email,
    userId: input.user.id,
    url: url.href,
    locale: locale === 'zh-CN' ? 'zh-CN' : 'en'
  })
}
export async function sendPasswordResetEmail(
  input: AuthMail,
  request?: Request
) {
  try {
    const result = await sendAuthMail('reset', input, request)
    if (result && result.code !== 'ACCEPTED' && result.code !== 'SIMULATED')
      console.warn('[mail] reset', result)
  } catch {
    console.warn('[mail] reset unavailable')
  }
}

export async function markPasswordSet({ user }: { user: { id: string } }) {
  // Merge in PostgreSQL so a concurrent profile edit cannot be overwritten.
  await client.$executeRaw`
    UPDATE ${appTable('users')}
    SET extra_fields = (CASE WHEN jsonb_typeof(extra_fields) = 'object' THEN extra_fields ELSE '{}'::jsonb END)
        || '{"hasPassword":true,"passwordGenerated":false}'::jsonb,
        updated_at = clock_timestamp() AT TIME ZONE 'UTC'
    WHERE id = ${user.id}`
}

export async function reserveVerification(userId: string, role: number) {
  const { value } = await readSettingFromPrimary('mail')
  if (!verificationAvailable(value, role)) return 'disabled'
  const allowed = await client.$transaction(
    async (tx) =>
      (await takeVerificationCooldown(tx, userId)) &&
      (await takeQuota(
        tx,
        'verify.day',
        userId,
        value.limits.verifyPerDay,
        86400
      ))
  )
  return allowed ? 'allowed' : 'limited'
}

export async function sendVerification(input: AuthMail, request?: Request) {
  const result = await sendAuthMail('verify', input, request)
  return result?.code === 'ACCEPTED'
}

export async function afterVerification(user: { id: string; email: string }) {
  await client.user.updateMany({
    where: {
      id: user.id,
      email: user.email,
      emailVerified: true,
      emailVerifiedAt: null
    },
    data: { emailVerifiedAt: new Date() }
  })
}
