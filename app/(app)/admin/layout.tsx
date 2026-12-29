import { noIndex } from '@/libs/metadata'
import { Box, Flex } from '@chakra-ui/react'
import { getTranslations } from 'next-intl/server'
import { Suspense, type ReactNode } from 'react'
import { WorkspaceSwitch } from '../_components/layout/WorkspaceSwitch'
import { AdminNavigation } from './_components/navigation'
import { guardAdminPage } from './_components/guard'

export const metadata = noIndex

async function Console({ children }: { children: ReactNode }) {
  await guardAdminPage()
  const t = await getTranslations('admin.nav')
  return (
    <Flex
      direction={{ base: 'column', md: 'row' }}
      gap={{ base: 5, md: 8 }}
      colorPalette="teal"
    >
      <Box
        as="aside"
        w={{ md: '216px' }}
        flexShrink={0}
        position={{ md: 'sticky' }}
        top={{ md: '20' }}
        alignSelf={{ md: 'flex-start' }}
      >
        <WorkspaceSwitch admin />
        <AdminNavigation
          labels={{
            overview: t('overview'),
            users: t('users'),
            pastes: t('pastes'),
            comments: t('comments'),
            announcements: t('announcements'),
            system: t('system')
          }}
        />
      </Box>
      <Box as="section" flex="1" minW="0">
        {children}
      </Box>
    </Flex>
  )
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense>
      <Console>{children}</Console>
    </Suspense>
  )
}
