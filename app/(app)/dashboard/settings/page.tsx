import { pageMetadata } from '@/libs/metadata'
import { IntlClientProvider } from '@/components/server-provider'
import { Card, CardBody, Grid, Heading } from '@chakra-ui/react'
import { pick } from 'lodash-es'
import { type AbstractIntlMessages } from 'next-intl'
import { getLocale, getMessages, getTranslations } from 'next-intl/server'
import { Suspense } from 'react'
import { getCurrentActiveUser } from '@/libs/dal/auth'
import { getSafeUserProfileDTO } from '@/libs/dal/user'
import { weatherConfig } from '@/libs/weather/config'
import AppSettings from './_components/app-settings'
import ProfilesLoading from './_components/profile-loading'
import ProfileSection from './_components/profile-section'

export function generateMetadata() {
  return pageMetadata('settings')
}

async function Preferences() {
  const user = await getCurrentActiveUser()
  const profile = user && (await getSafeUserProfileDTO(user.id))
  return <AppSettings weather={profile?.weather} />
}

export default async function SettingsPage() {
  const [locale, messages, t] = await Promise.all([
    getLocale(),
    getMessages(),
    getTranslations('dashboard.settings')
  ])
  return (
    <IntlClientProvider
      locale={locale}
      messages={
        pick(
          messages,
          'validation',
          'dashboard.settings',
          ...(weatherConfig() ? ['dashboard.weather'] : []),
          'components.profile_form',
          'components.change_password_form',
          'components.twice_confirmation',
          'actions.user',
          'errors'
        ) as AbstractIntlMessages
      }
    >
      <Grid gap={6}>
        <Suspense fallback={<ProfilesLoading />}>
          <ProfileSection />
        </Suspense>
        <Card.Root
          variant="outline"
          bg="bg.panel"
          borderColor="border"
          rounded="xl"
          shadow="xs"
        >
          <Card.Header>
            <Heading size="md">{t('apps.title')}</Heading>
          </Card.Header>
          <CardBody pt="0">
            {weatherConfig() ? (
              <Suspense>
                <Preferences />
              </Suspense>
            ) : (
              <AppSettings />
            )}
          </CardBody>
        </Card.Root>
      </Grid>
    </IntlClientProvider>
  )
}
