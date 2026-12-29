'use client'

import { Skeleton } from '@/components/ui/skeleton'
import { Box, Card, Grid, Separator, SimpleGrid, Stack } from '@chakra-ui/react'
import {
  BlockButtonSkeleton,
  FormInputSkeleton,
  XLargeAvatarSkeleton
} from '../../_components/skeleton'

export default function ProfilesLoading() {
  return (
    <Card.Root
      variant="outline"
      bg="bg.panel"
      borderColor="border"
      rounded="xl"
      shadow="xs"
    >
      <Card.Header>
        <Stack gap="2">
          <Skeleton height="22px" width="120px" />
          <Skeleton height="16px" width="280px" maxW="full" />
        </Stack>
      </Card.Header>
      <Card.Body pt="2">
        <Grid
          templateColumns={{
            base: '1fr',
            md: 'minmax(0, 1.2fr) minmax(276px, 0.85fr)'
          }}
          gap={{ base: 6, md: 8 }}
          alignItems="start"
        >
          <Stack gap="4">
            <FormInputSkeleton />
            <FormInputSkeleton />
            <FormInputSkeleton />
            <FormInputSkeleton />
            <Skeleton height="38px" width="88px" rounded="lg" />
          </Stack>

          <Box
            borderLeftWidth={{ base: 0, md: '1px' }}
            borderTopWidth={{ base: '1px', md: 0 }}
            borderColor="border"
            pl={{ base: 0, md: 7 }}
            pt={{ base: 6, md: 0 }}
          >
            <Stack gap="4">
              <Stack align="center" gap="2" pb="2">
                <XLargeAvatarSkeleton />
                <Skeleton height="18px" width="100px" />
                <Skeleton height="14px" width="140px" />
              </Stack>
              <BlockButtonSkeleton />
              <BlockButtonSkeleton />
              <Separator borderColor="border" />
              <SimpleGrid columns={1} gap="3">
                <Skeleton height="18px" width="64px" />
                <BlockButtonSkeleton />
                <BlockButtonSkeleton />
              </SimpleGrid>
            </Stack>
          </Box>
        </Grid>
      </Card.Body>
    </Card.Root>
  )
}
