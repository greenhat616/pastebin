// Note that it is a Server Component
import { ClientIntlProvider } from '@/components/client-intl-provider'
import type { AbstractIntlMessages } from 'next-intl'
import { getTimeZone } from 'next-intl/server'
import 'server-only'

type IntlProviderProps = {
  locale: string
  messages: AbstractIntlMessages
  children: React.ReactNode
}

export async function IntlClientProvider({
  locale,
  messages,
  children
}: IntlProviderProps) {
  const timeZone = await getTimeZone({ locale })
  return (
    <ClientIntlProvider locale={locale} timeZone={timeZone} messages={messages}>
      {children}
    </ClientIntlProvider>
  )
}
