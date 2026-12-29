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
import { WorkspaceSwitch } from '../_components/layout/WorkspaceSwitch'
import { env } from '@/env.mjs'
import { Role } from '@/enums/user'

export const metadata = noIndex

type DashboardLayoutProps = {
  children: React.ReactNode
}

async function AsideNavSection() {
  const [locale, messages, user] = await Promise.all([
    getLocale(),
    getMessages(),
    getCurrentActiveUser()
  ])
  const nav = (
    <IntlClientProvider
      locale={locale}
      messages={pick(messages, 'dashboard.nav') as AbstractIntlMessages}
    >
      <AsideNav items={dashboardConfig.sidebarNavItems} />
    </IntlClientProvider>
  )
  if (user?.role !== Role.Admin || env.ADMIN_CONSOLE_ENABLED !== 'true')
    return nav
  return (
    <Box
      w={{ md: '216px' }}
      flexShrink={0}
      position={{ md: 'sticky' }}
      top={{ md: '20' }}
      alignSelf={{ md: 'flex-start' }}
    >
      <WorkspaceSwitch admin={false} />
      {nav}
    </Box>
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
