import { writesEnabled } from '@/libs/dal/admin/console'
import { getDisplaySettings } from '@/libs/dal/admin/tasks'
import { adminMetadata } from '@/libs/metadata'
import { Text } from '@chakra-ui/react'
import { getTranslations } from 'next-intl/server'
import { guardAdminPage } from '../../_components/guard'
import { SystemPage } from '../system-page'
import { DisplayPanel } from '../operations'
import { resolveHitokotoApiUrl } from '@/libs/hitokoto'
export const generateMetadata = () => adminMetadata('system')
export default async function Display() {
  await guardAdminPage()
  const settings = await getDisplaySettings()
  const t = await getTranslations('admin.ops')
  return (
    <SystemPage active="display">
      {settings ? (
        <DisplayPanel
          key={settings.version}
          {...settings}
          editable={writesEnabled('system')}
          quotesAvailable={!!resolveHitokotoApiUrl()}
        />
      ) : (
        <Text color="fg.warning">{t('displayUnavailable')}</Text>
      )}
    </SystemPage>
  )
}
