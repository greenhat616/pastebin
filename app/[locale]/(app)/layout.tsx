import { IntlClientProvider } from '@/components/server-provider'
import { getHeaderSessionDTO } from '@/libs/dal/auth'
import { pick } from 'lodash-es'
import { AbstractIntlMessages } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import { ReactNode, Suspense } from 'react'
import { Header } from './_components/layout/Header'

type Props = {
  children: ReactNode
}

async function HeaderSection() {
  const [session, locale, messages] = await Promise.all([
    getHeaderSessionDTO(),
    getLocale(),
    getMessages()
  ])
  return (
    <IntlClientProvider
      locale={locale}
      messages={pick(messages, 'app.nav') as AbstractIntlMessages}
    >
      <Header session={session} />
    </IntlClientProvider>
  )
}

export default function AppLayout({ children }: Props) {
  return (
    <>
      <Suspense fallback={<nav className="bg-gray-800 h-16" />}>
        <HeaderSection />
      </Suspense>
      <main>
        <div className="mx-auto max-w-7xl px-3 py-6 sm:px-6 lg:px-8">
          <Suspense>{children}</Suspense>
        </div>
      </main>
    </>
  )
}
