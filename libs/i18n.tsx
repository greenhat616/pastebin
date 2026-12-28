import { env } from '@/env.mjs'
import { routing } from '@/libs/navigation'
import { hasLocale } from 'next-intl'
import { getRequestConfig } from 'next-intl/server'
import { headers } from 'next/headers'
import type React from 'react'

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale
  const header = await headers()
  const now = header.get('x-now')
  const timeZone = header.get('x-time-zone') ?? 'Asia/Shanghai'
  return {
    locale,
    now: now ? new Date(now) : undefined,
    timeZone,
    messages: (await import(`@/messages/${locale}.json`)).default,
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
