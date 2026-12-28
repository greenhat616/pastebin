import React, { Suspense } from 'react'

// Global CSS
import '@/styles/global.css'

import { IntlClientProvider } from '@/components/server-provider'
import { Toaster } from '@/components/ui/toaster'
import { Provider } from '@/components/ui/provider'
import { UnoCSSIndicator } from '@/components/uno-css-indicator'
import { routing } from '@/libs/navigation'
import { Analytics } from '@vercel/analytics/react'
import { Metadata } from 'next'
import { hasLocale } from 'next-intl'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Fira_Code } from 'next/font/google'
import { notFound } from 'next/navigation'

const firaCode = Fira_Code({
  variable: '--font-fira-code',
  subsets: ['latin', 'cyrillic']
})

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}

export async function generateMetadata({
  params
}: Omit<Props, 'children'>): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) return {}
  const t = await getTranslations({
    locale,
    namespace: 'app'
  })

  return {
    title: t('name'),
    description: t('description')
  }
}

type Props = {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) notFound()
  setRequestLocale(locale)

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
