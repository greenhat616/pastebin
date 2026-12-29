import Link from 'next/link'
import type { ReactNode } from 'react'
import { getTranslations } from 'next-intl/server'
import { getCurrentUserAuthRecord } from '@/libs/dal/auth'
import { getSiteSettings } from '@/libs/dal/settings'
import { healthCheck } from '@/libs/mail/config'
import { canPublish } from '@/libs/settings/publishing'

export async function Publishing({ children }: { children: ReactNode }) {
  const [
    user,
    {
      mail: { value }
    },
    t
  ] = await Promise.all([
    getCurrentUserAuthRecord(),
    getSiteSettings(),
    getTranslations('home')
  ])
  const writer = user && !user.isSuspend && !user.deletedAt ? user : null
  if (!canPublish(value, writer)) {
    return (
      <section className="rounded-xl border border-border bg-card px-6 py-12 text-center">
        <h1 className="mb-4 text-xl font-semibold">
          {writer ? t('verifyFirst') : t('signInFirst')}
        </h1>
        <Link
          className="underline underline-offset-4"
          href={writer ? '/dashboard/settings' : '/auth/signin?callbackUrl=/'}
        >
          {writer ? t('verify') : t('signIn')}
        </Link>
      </section>
    )
  }
  if (
    writer &&
    !writer.emailVerified &&
    value.verification !== 'off' &&
    value.enabled &&
    healthCheck().ready
  ) {
    return (
      <>
        <Link
          className="self-start text-sm underline underline-offset-4"
          href="/dashboard/settings"
        >
          {value.verification === 'required_write' ? t('grace') : t('verify')}
        </Link>
        {children}
      </>
    )
  }
  return children
}
