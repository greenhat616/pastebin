import { pageMetadata } from '@/libs/metadata'
import { IntlClientProvider } from '@/components/server-provider'
import { InboxList } from '@/components/notifications'
import { getCurrentActiveUser } from '@/libs/dal/auth'
import { listUserNotifications } from '@/libs/dal/notifications'
import { getLocale, getMessages, getTranslations } from 'next-intl/server'
import { z } from 'zod'
import Header from '../_components/header'
import Shell from '../_components/shell'

const filterSchema = z.enum([
  'all',
  'unread',
  'COMMENT_ON_PASTE',
  'REPLY_TO_COMMENT',
  'MENTION_IN_COMMENT'
])
export function generateMetadata() {
  return pageMetadata('notifications')
}

export default async function NotificationsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [user, t, locale, messages, params] = await Promise.all([
    getCurrentActiveUser(),
    getTranslations('dashboard.notifications'),
    getLocale(),
    getMessages(),
    searchParams
  ])
  if (!user) return null
  const filter = filterSchema.catch('all').parse(params.filter)
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(100000)
    .catch(1)
    .parse(params.page)
  const inbox = await listUserNotifications(user.id, filter, page)
  return (
    <Shell>
      <Header heading={t('heading')} text={t('subtitle')} />
      <IntlClientProvider
        locale={locale}
        messages={{ dashboard: messages.dashboard }}
      >
        <InboxList inbox={inbox} filter={filter} page={page} />
      </IntlClientProvider>
    </Shell>
  )
}
