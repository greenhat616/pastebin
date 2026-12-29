'use server'

import {
  isSupportedLocale,
  LOCALE_COOKIE_MAX_AGE,
  LOCALE_COOKIE_NAME,
  type AppLocale
} from '@/libs/locale'
import { cookies } from 'next/headers'

export async function setLocaleAction(
  locale: string
): Promise<AppLocale | null> {
  if (!isSupportedLocale(locale)) {
    return null
  }
  const cookieStore = await cookies()
  cookieStore.set(LOCALE_COOKIE_NAME, locale, {
    path: '/',
    maxAge: LOCALE_COOKIE_MAX_AGE,
    sameSite: 'lax'
  })
  return locale
}
