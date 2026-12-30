import { writesEnabled } from '@/libs/dal/admin/console'
import { getMailSettings } from '@/libs/dal/admin/tasks'
import { adminMetadata } from '@/libs/metadata'
import { Text } from '@chakra-ui/react'
import { getTranslations } from 'next-intl/server'
import { guardAdminPage } from '../../_components/guard'
import { SystemPage } from '../system-page'
import { MailPanel } from '../mail'

export const generateMetadata = () => adminMetadata('system')
export default async function Mail() {
  await guardAdminPage()
  const settings = await getMailSettings()
  const t = await getTranslations('admin.ops')
  return (
    <SystemPage active="mail">
      {settings ? (
        <MailPanel
          key={settings.version}
          {...settings}
          editable={writesEnabled('system')}
        />
      ) : (
        <Text color="fg.warning">{t('mailUnavailable')}</Text>
      )}
    </SystemPage>
  )
}
