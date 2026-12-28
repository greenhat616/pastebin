import React from 'react'

// Global CSS
// import 'uno.css'
import '@/styles/global.scss'

// Lib
import { Analytics } from '@vercel/analytics/react'
// import { useLocale } from 'next-intl'
import { notFound } from 'next/navigation'
// import { Inter } from 'next/font/google'

import { Metadata } from 'next'
import {
  getFormatter,
  getLocale,
  getNow,
  getTimeZone,
  getTranslations
} from 'next-intl/server'

import { UnoCSSIndicator } from '@/components/uno-css-indicator'
import { Fira_Code } from 'next/font/google'
import { QueryClientProvider } from '@/components/provider'
import { Toaster } from '@/components/ui/toaster'
import { Provider } from '@/components/ui/provider'
const firaCode = Fira_Code({
  variable: '--font-fira-code',
  subsets: ['latin', 'cyrillic']
})

export async function generateMetadata({
  params
}: Omit<Props, 'children'>): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({
    locale: locale,
    namespace: 'app'
  })
  const formatter = await getFormatter({ locale })
  const now = await getNow({ locale })
  const timeZone = await getTimeZone({ locale })

  return {
    title: t('name'),
    description: t('description'),
    other: {
      currentYear: formatter.dateTime(now, { year: 'numeric' }),
      timeZone: timeZone || 'Asia/Shanghai'
    }
  }
}

type Props = {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale: paramLocale } = await params
  const locale = await getLocale()
  if (paramLocale !== locale) notFound()
  return (
    <html lang={locale} suppressHydrationWarning>
      <body className={`${firaCode.variable} font-sans`}>
        <Provider>
          <QueryClientProvider>
            <UnoCSSIndicator />
            {children}
            <Analytics />
            <Toaster />
          </QueryClientProvider>
        </Provider>
      </body>
    </html>
  )
}
