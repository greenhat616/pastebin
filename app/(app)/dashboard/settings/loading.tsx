'use client'

import { Skeleton } from '@/components/ui/skeleton'
import { Card, CardBody, Grid, SimpleGrid } from '@chakra-ui/react'
import { FormInputSkeleton } from '../_components/skeleton'
import ProfilesLoading from './_components/profile-loading'

export default function SettingsLoading() {
  return (
    <Grid gap={6}>
      <ProfilesLoading />
      <Card.Root
        variant="outline"
        bg="bg.panel"
        borderColor="border"
        rounded="xl"
        shadow="xs"
      >
        <Card.Header>
          <Skeleton height="22px" width="100px" />
        </Card.Header>
        <CardBody pt="0">
          <SimpleGrid columns={{ base: 1, md: 2 }} gap="5">
            <FormInputSkeleton />
            <FormInputSkeleton />
          </SimpleGrid>
          <Skeleton height="38px" width="88px" rounded="lg" mt="5" />
        </CardBody>
      </Card.Root>
    </Grid>
  )
}
