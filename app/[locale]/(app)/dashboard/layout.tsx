import { dashboardConfig } from '@/config/dashboard'
import { getCurrentActiveUser } from '@/libs/dal/auth'
import { redirect } from '@/libs/navigation'
import { Box, Flex } from '@chakra-ui/react'
import { getLocale } from 'next-intl/server'
import AsideNav from './_components/aside-nav'

type DashboardLayoutProps = {
  children: React.ReactNode
}

export default async function DashboardLayout(props: DashboardLayoutProps) {
  const user = await getCurrentActiveUser()
  if (!user) {
    const locale = await getLocale()
    redirect({ href: '/auth/signin', locale })
  }
  return (
    <Flex className="mt-5 gap-5">
      <AsideNav items={dashboardConfig.sidebarNavItems} />
      <Box as="main" className="flex-1 container">
        {props.children}
      </Box>
    </Flex>
  )
}
