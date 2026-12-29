import { IntlClientProvider } from '@/components/server-provider'
import { getDashboard, type ActivityFilter } from '@/libs/dal/dashboard'
import { pageMetadata } from '@/libs/metadata'
import { Grid, Skeleton, Stack, SimpleGrid } from '@chakra-ui/react'
import { getLocale, getMessages } from 'next-intl/server'
import { Suspense } from 'react'
import { Activity, Languages } from './_components/overview-feed'
import { Metrics, Recent } from './_components/overview'

export function generateMetadata() {
  return pageMetadata('overview')
}

async function Overview({
  page,
  filter
}: {
  page: number
  filter: ActivityFilter
}) {
  const [data, locale, messages] = await Promise.all([
    getDashboard(page),
    getLocale(),
    getMessages()
  ])
  if (!data) return null
  return (
    <Stack gap="6" minW="0">
      <Metrics data={data} page={page} filter={filter} />
      <IntlClientProvider
        locale={locale}
        messages={{ dashboard: { overview: messages.dashboard.overview } }}
      >
        <Recent data={data} page={page} filter={filter} />
      </IntlClientProvider>
      <Grid
        templateColumns={{
          base: 'minmax(0,1fr)',
          xl: 'minmax(0,5fr) minmax(0,7fr)'
        }}
        gap="5"
      >
        <Languages languages={data.languages} />
        <Suspense fallback={<Skeleton rounded="xl" h="72" />}>
          <Activity filter={filter} page={page} />
        </Suspense>
      </Grid>
    </Stack>
  )
}

export default async function DashboardPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { due, activity } = await searchParams
  const page =
    typeof due === 'string' && /^[1-9]\d{0,5}$/.test(due) ? Number(due) : 0
  const filter = activity === 'open' || activity === 'unread' ? activity : 'all'
  return (
    <Suspense
      fallback={
        <Stack gap="6">
          <Skeleton height="20" w="60" />
          <SimpleGrid columns={{ base: 2, xl: 4 }} gap="4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} rounded="xl" h="28" />
            ))}
          </SimpleGrid>
          <Skeleton rounded="xl" h="96" />
        </Stack>
      }
    >
      <Overview page={page} filter={filter} />
    </Suspense>
  )
}
