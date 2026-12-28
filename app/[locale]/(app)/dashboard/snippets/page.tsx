import { IntlClientProvider } from '@/components/server-provider'
import { type Paste } from '@/generated/prisma/client'
import { getCurrentSession } from '@/libs/dal/auth'
import { getUserVisibleSnippets } from '@/libs/dal/paste'
import { pick } from 'lodash-es'
import { AbstractIntlMessages, useLocale, useMessages } from 'next-intl'
import { getLocale, getTimeZone, getTranslations } from 'next-intl/server'
import { HiOutlineInbox } from 'react-icons/hi2'
import Header from '../_components/header'
import Shell from '../_components/shell'
import { AddButton } from './_components/button'
import Snippet from './_components/snippet'

function AddButtonIntlProvider({ children }: { children: React.ReactNode }) {
  const locale = useLocale()
  const messages = useMessages()
  return (
    <IntlClientProvider
      locale={locale}
      messages={pick(messages, 'components') as AbstractIntlMessages}
    >
      {children}
    </IntlClientProvider>
  )
}

export default async function SnippetsPage() {
  const [locale, session, t] = await Promise.all([
    getLocale(),
    getCurrentSession(),
    getTranslations('dashboard.snippets')
  ])
  const timeZone = await getTimeZone({ locale })
  const snippets = session ? await getUserVisibleSnippets(session.user.id) : []

  return (
    <Shell>
      <Header heading={t('heading')} text={t('subtitle')}>
        <AddButtonIntlProvider>
          <AddButton username={session?.user.name as string} />
        </AddButtonIntlProvider>
      </Header>
      {snippets.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
          {snippets.map((snippet, index) => (
            <Snippet
              key={snippet.id}
              snippet={snippet as Paste}
              timeZone={timeZone}
              locale={locale}
              index={index}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-xl mt-10">
          <div className="flex items-center h-[150px] justify-center">
            <HiOutlineInbox size={50} className="text-muted-foreground/40" />
          </div>

          <h2 className="text-center text-sm text-muted-foreground">
            {t('empty')}
          </h2>
        </div>
      )}
    </Shell>
  )
}
