import { noIndex } from '@/libs/metadata'
import { IntlClientProvider } from '@/components/server-provider'
import { dashboardConfig } from '@/config/dashboard'
import { getCurrentActiveUser } from '@/libs/dal/auth'
import { redirect } from '@/libs/navigation'
import { Box, Flex } from '@chakra-ui/react'
import { pick } from 'lodash-es'
import { type AbstractIntlMessages } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import { Suspense } from 'react'
import AsideNav from './_components/aside-nav'

export const metadata = noIndex

type DashboardLayoutProps = {
  children: React.ReactNode
}

async function AsideNavSection() {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()])
  return (
    <IntlClientProvider
      locale={locale}
      messages={pick(messages, 'dashboard.nav') as AbstractIntlMessages}
    >
      <AsideNav items={dashboardConfig.sidebarNavItems} />
    </IntlClientProvider>
  )
}

async function DashboardGuard({ children }: { children: React.ReactNode }) {
  const user = await getCurrentActiveUser()
  if (!user) {
    redirect('/auth/signin')
  }
  return <>{children}</>
}

export default function DashboardLayout(props: DashboardLayoutProps) {
  return (
    <Flex
      direction={{ base: 'column', md: 'row' }}
      gap={{ base: 5, md: 8 }}
      align="stretch"
    >
      <Suspense
        fallback={<Box display={{ base: 'none', md: 'block' }} w="216px" />}
      >
        <AsideNavSection />
      </Suspense>
      <Box as="section" flex="1" minW="0">
        <Suspense>
          <DashboardGuard>{props.children}</DashboardGuard>
        </Suspense>
      </Box>
    </Flex>
  )
}
