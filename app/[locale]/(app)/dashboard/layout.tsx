import { dashboardConfig } from '@/config/dashboard'
import { getCurrentActiveUser } from '@/libs/dal/auth'
import { redirect } from '@/libs/navigation'
import { Box, Flex } from '@chakra-ui/react'
import { getLocale } from 'next-intl/server'
import { Suspense } from 'react'
import AsideNav from './_components/aside-nav'

type DashboardLayoutProps = {
  children: React.ReactNode
}

async function DashboardGuard({ children }: { children: React.ReactNode }) {
  const user = await getCurrentActiveUser()
  if (!user) {
    const locale = await getLocale()
    redirect({ href: '/auth/signin', locale })
  }
  return <>{children}</>
}

export default function DashboardLayout(props: DashboardLayoutProps) {
  return (
    <Flex className="mt-5 gap-5">
      <AsideNav items={dashboardConfig.sidebarNavItems} />
      <Box as="main" className="flex-1 container">
        <Suspense>
          <DashboardGuard>{props.children}</DashboardGuard>
        </Suspense>
      </Box>
    </Flex>
  )
}
