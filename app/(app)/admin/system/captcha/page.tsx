import { writesEnabled } from '@/libs/dal/admin/console'
import { getCaptchaSettings } from '@/libs/dal/admin/tasks'
import { adminMetadata } from '@/libs/metadata'
import { Text } from '@chakra-ui/react'
import { getTranslations } from 'next-intl/server'
import { guardAdminPage } from '../../_components/guard'
import { SystemPage } from '../system-page'
import { CaptchaPanel } from '../captcha'

export const generateMetadata = () => adminMetadata('system')
export default async function Captcha() {
  await guardAdminPage()
  const settings = await getCaptchaSettings()
  const t = await getTranslations('admin.ops')
  return (
    <SystemPage active="captcha">
      {settings ? (
        <CaptchaPanel
          key={settings.version}
          {...settings}
          editable={writesEnabled('system')}
        />
      ) : (
        <Text color="fg.warning">{t('captchaUnavailable')}</Text>
      )}
    </SystemPage>
  )
}
