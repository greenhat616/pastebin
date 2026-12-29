import { pageMetadata } from '@/libs/metadata'
import { IntlClientProvider } from '@/components/server-provider'
import { getCurrentActiveUser } from '@/libs/dal/auth'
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
import { Removed } from './_components/removed'
import { myRemovedPastes } from '@/libs/dal/removed'

export function generateMetadata() {
  return pageMetadata('snippets')
}

export default async function SnippetsPage({
  searchParams
}: {
  searchParams: Promise<{ removedAfter?: string }>
}) {
  const [locale, messages, viewer, t] = await Promise.all([
    getLocale(),
    getMessages(),
    getCurrentActiveUser(),
    getTranslations('dashboard.snippets')
  ])
  const timeZone = await getTimeZone({ locale })
  const snippets = viewer ? await getUserVisibleSnippets(viewer.id) : []
  const removed = viewer
    ? await myRemovedPastes((await searchParams).removedAfter)
    : null
  const clientMessages = pick(
    messages,
    'errors',
    'components',
    'dashboard.waive',
    'dashboard.snippets'
  ) as AbstractIntlMessages

  return (
    <Shell>
      <IntlClientProvider locale={locale} messages={clientMessages}>
        <Header heading={t('heading')} text={t('subtitle')}>
          <AddButton username={viewer?.name as string} />
        </Header>
        {removed && <Removed page={removed} />}
        <SnippetsBoard
          initialSnippets={snippets}
          locale={locale}
          timeZone={timeZone}
        />
      </IntlClientProvider>
    </Shell>
  )
}
