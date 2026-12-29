import { env } from '@/env.mjs'
import { brandSuffix } from '@/libs/metadata'
import React, { Suspense } from 'react'

// Global CSS
import '@/styles/global.css'

import { IntlClientProvider } from '@/components/server-provider'
import { Provider } from '@/components/ui/provider'
import { Toaster } from '@/components/ui/toaster'
import { UnoCSSIndicator } from '@/components/uno-css-indicator'
import { DEFAULT_LOCALE } from '@/libs/locale'
import { Analytics } from '@vercel/analytics/react'
import { Metadata } from 'next'
import { getLocale, getTranslations } from 'next-intl/server'
import { Fira_Code } from 'next/font/google'

const firaCode = Fira_Code({
  variable: '--font-fira-code',
  subsets: ['latin', 'cyrillic']
})

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('app')

  return {
    metadataBase: new URL(env.NEXT_PUBLIC_APP_URL),
    title: { default: t('name'), template: '%s' + brandSuffix(t('name')) },
    description: t('description')
  }
}

type Props = {
  children: React.ReactNode
}

async function RootShell({ children }: Props) {
  const locale = await getLocale()

  return (
    <html lang={locale} suppressHydrationWarning>
      <body className={`${firaCode.variable} font-sans`}>
        <Provider>
          <IntlClientProvider locale={locale} messages={{}}>
            <UnoCSSIndicator />
            <Suspense>{children}</Suspense>
            <Analytics />
            <Toaster />
          </IntlClientProvider>
        </Provider>
      </body>
    </html>
  )
}

export default function RootLayout({ children }: Props) {
  return (
    <Suspense
      fallback={
        <html lang={DEFAULT_LOCALE} suppressHydrationWarning>
          <body className={`${firaCode.variable} font-sans`} />
        </html>
      }
    >
      <RootShell>{children}</RootShell>
    </Suspense>
  )
}
