'use client'

import {
  NextIntlClientProvider,
  type AbstractIntlMessages,
  type Formats
} from 'next-intl'
import type React from 'react'

export type ClientIntlProviderProps = {
  locale: string
  timeZone: string
  formats?: Partial<Formats>
  messages: AbstractIntlMessages
  children: React.ReactNode
}

export function ClientIntlProvider({
  locale,
  timeZone,
  formats,
  messages,
  children
}: ClientIntlProviderProps) {
  return (
    <NextIntlClientProvider
      locale={locale}
      timeZone={timeZone}
      formats={formats}
      messages={messages}
    >
      {children}
    </NextIntlClientProvider>
  )
}
