import { pageMetadata } from '@/libs/metadata'
import { IntlClientProvider } from '@/components/server-provider'
import { getCurrentSession } from '@/libs/dal/auth'
import { getUserVisibleSnippets } from '@/libs/dal/paste'
import { pick } from 'lodash-es'
import { type AbstractIntlMessages } from 'next-intl'
import {
  getLocale,
  getMessages,
  getTimeZone,
  getTranslations
} from 'next-intl/server'
import Header from '../_components/header'
import Shell from '../_components/shell'
import { AddButton } from './_components/button'
import SnippetsBoard from './_components/snippets-board'

export function generateMetadata() {
  return pageMetadata('snippets')
}

export default async function SnippetsPage() {
  const [locale, messages, session, t] = await Promise.all([
    getLocale(),
    getMessages(),
    getCurrentSession(),
    getTranslations('dashboard.snippets')
  ])
  const timeZone = await getTimeZone({ locale })
  const snippets = session ? await getUserVisibleSnippets(session.user.id) : []
  const clientMessages = pick(
    messages,
    'components',
    'dashboard.snippets'
  ) as AbstractIntlMessages

  return (
    <Shell>
      <IntlClientProvider locale={locale} messages={clientMessages}>
        <Header heading={t('heading')} text={t('subtitle')}>
          <AddButton username={session?.user.name as string} />
        </Header>
        <SnippetsBoard
          initialSnippets={snippets}
          locale={locale}
          timeZone={timeZone}
        />
      </IntlClientProvider>
    </Shell>
  )
}
