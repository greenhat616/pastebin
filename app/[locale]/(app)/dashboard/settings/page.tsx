import { Card, CardBody, Grid, Heading } from '@chakra-ui/react'
import { Suspense } from 'react'
import AppSettings from './_components/app-settings'
import ProfilesLoading from './_components/profile-loading'
import ProfileSection from './_components/profile-section'

export default async function SettingsPage() {
  return (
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
  )
}
