import { pageMetadata } from '@/libs/metadata'
import { IntlClientProvider } from '@/components/server-provider'
import { Card, CardBody, Grid, Heading } from '@chakra-ui/react'
import { pick } from 'lodash-es'
import { type AbstractIntlMessages } from 'next-intl'
import { getLocale, getMessages, getTranslations } from 'next-intl/server'
import { Suspense } from 'react'
import { getSiteSettings, readSettingFromPrimary } from '@/libs/dal/settings'
import { Role } from '@/enums/user'
import { verificationAvailable } from '@/libs/mail/config'
import { EmailVerification } from './_components/email-verification'
import { getCurrentUserAuthRecord, getCurrentActiveUser } from '@/libs/dal/auth'
import { getSafeUserProfileDTO } from '@/libs/dal/user'
import { weatherConfig } from '@/libs/weather/config'
import AppSettings from './_components/app-settings'
import ProfilesLoading from './_components/profile-loading'
import ProfileSection from './_components/profile-section'

export function generateMetadata() {
  return pageMetadata('settings')
}

async function EmailStatus() {
  const user = await getCurrentUserAuthRecord()
  if (!user || user.isSuspend || user.deletedAt) return null
  const { value } =
    user.role === Role.Admin
      ? await readSettingFromPrimary('mail')
      : (await getSiteSettings()).mail
  const available = verificationAvailable(value, user.role)
  if (
    !user.emailVerified &&
    !available &&
    value.verification !== 'required_write'
  )
    return null
  return (
    <EmailVerification
      email={user.email}
      verified={user.emailVerified}
      available={available}
    />
  )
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
        <Suspense>
          <EmailStatus />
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
