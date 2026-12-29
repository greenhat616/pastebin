import { pageMetadata } from '@/libs/metadata'
import { getCurrentActiveUser } from '@/libs/dal/auth'
import { formatFullDate } from '@/utils/formatter'
import { getLocale, getTimeZone, getTranslations } from 'next-intl/server'
import Header from './_components/header'
import Shell from './_components/shell'

export function generateMetadata() {
  return pageMetadata('overview')
}

export default async function DashboardPage() {
  const [viewer, locale, t] = await Promise.all([
    getCurrentActiveUser(),
    getLocale(),
    getTranslations('dashboard.overview')
  ])
  const timeZone = await getTimeZone({ locale })
  const now = formatFullDate(new Date(), { locale, timeZone })
  return (
    <Shell>
      <Header
        heading={t('heading')}
        text={t('welcome', {
          name: viewer?.name || '',
          date: now
        })}
      />
    </Shell>
  )
}
