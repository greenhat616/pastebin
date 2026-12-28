import { IntlClientProvider } from '@/components/server-provider'
import { Card, CardBody, Grid, Heading } from '@chakra-ui/react'
import { pick } from 'lodash-es'
import { type AbstractIntlMessages } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import { Suspense } from 'react'
import AppSettings from './_components/app-settings'
import ProfilesLoading from './_components/profile-loading'
import ProfileSection from './_components/profile-section'

export default async function SettingsPage() {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()])
  return (
    <IntlClientProvider
      locale={locale}
      messages={
        pick(
          messages,
          'validation',
          'components.profile_form',
          'components.change_password_form',
          'actions.user',
          'errors'
        ) as AbstractIntlMessages
      }
    >
      <Grid gap={10}>
        <Suspense fallback={<ProfilesLoading />}>
          <ProfileSection />
        </Suspense>
        <Card.Root variant="outline" rounded={'16px'}>
          <Card.Header>
            <Heading size="md">Apps</Heading>
          </Card.Header>
          <CardBody pt="0">
            <AppSettings />
          </CardBody>
        </Card.Root>
      </Grid>
    </IntlClientProvider>
  )
}
