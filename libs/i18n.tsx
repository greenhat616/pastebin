import { env } from '@/env.mjs'
import {
  LOCALE_COOKIE_NAME,
  resolveRequestLocale,
  type AppLocale
} from '@/libs/locale'
import { getRequestConfig } from 'next-intl/server'
import { cookies, headers } from 'next/headers'
import type React from 'react'

async function loadMessages(locale: AppLocale) {
  if (locale === 'zh-CN') {
    return (await import('@/messages/zh-CN.json')).default
  }
  return (await import('@/messages/en.json')).default
}

export default getRequestConfig(async () => {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()])
  const locale = resolveRequestLocale({
    cookieLocale: cookieStore.get(LOCALE_COOKIE_NAME)?.value,
    acceptLanguage: headerStore.get('accept-language')
  })

  return {
    locale,
    timeZone: 'Asia/Shanghai',
    messages: await loadMessages(locale),
    defaultTranslationValues: {
      globalString: 'Global string',
      highlight: (chunks: React.ReactNode) => <strong>{chunks}</strong>
    },
    formats: {
      dateTime: {
        medium: {
          dateStyle: 'medium',
          timeStyle: 'short',
          hour12: false
        }
      }
    },
    onError(error) {
      if (
        error.message ===
        (env.NODE_ENV === 'production'
          ? 'MISSING_MESSAGE'
          : 'MISSING_MESSAGE: Could not resolve `missing` in `Index`.')
      ) {
        // Do nothing, this error is triggered on purpose
      } else {
        console.error(JSON.stringify(error.message))
      }
    },
    getMessageFallback({ key, namespace }) {
      return (
        '`getMessageFallback` called for ' +
        [namespace, key].filter((part) => part != null).join('.')
      )
    }
  }
})
