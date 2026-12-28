import { getCurrentSession } from '@/libs/dal/auth'
import { formatFullDate } from '@/utils/formatter'
import { getLocale, getTimeZone } from 'next-intl/server'
import Header from './_components/header'
import Shell from './_components/shell'

export default async function DashboardPage() {
  const session = await getCurrentSession()
  const locale = await getLocale()
  const timeZone = await getTimeZone({ locale })
  const now = formatFullDate(new Date(), { locale, timeZone })
  return (
    <Shell>
      <Header
        heading="Overviews"
        text={`Welcome back, ${session?.user.name}. Today is ${now}.`}
      />
    </Shell>
  )
}
