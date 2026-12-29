import { getTranslations } from 'next-intl/server'
import { HiOutlineInbox } from 'react-icons/hi2'
import Header from '../_components/header'
import Shell from '../_components/shell'

export default async function NotificationsPage() {
  const t = await getTranslations('dashboard.notifications')
  return (
    <Shell>
      <Header heading={t('heading')} text={t('subtitle')} />
      <div className="rounded-xl mt-10">
        <div className="flex items-center h-[150px] justify-center">
          <HiOutlineInbox size={50} className="text-muted-foreground/40" />
        </div>

        <h2 className="text-center text-sm text-muted-foreground">
          {t('empty')}
        </h2>
      </div>
    </Shell>
  )
}
