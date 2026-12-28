import { IntlClientProvider } from '@/components/server-provider'
import { getHeaderSessionDTO } from '@/libs/dal/auth'
import { pick } from 'lodash-es'
import { AbstractIntlMessages, useLocale, useMessages } from 'next-intl'
import { ReactNode } from 'react'
import { Header } from './_components/layout/Header'

type Props = {
  children: ReactNode
}

function HeaderIntlProvider({ children }: Props) {
  const locale = useLocale()
  const messages = useMessages()
  return (
    <IntlClientProvider
      locale={locale}
      messages={pick(messages, 'app.nav') as AbstractIntlMessages}
    >
      {children}
    </IntlClientProvider>
  )
}

export default async function AppLayout({ children }: Props) {
  const session = await getHeaderSessionDTO()
  return (
    <>
      <HeaderIntlProvider>
        <Header session={session} />
      </HeaderIntlProvider>
      <main>
        <div className="mx-auto max-w-7xl px-3 py-6 sm:px-6 lg:px-8">
          {children}
        </div>
      </main>
    </>
  )
}
