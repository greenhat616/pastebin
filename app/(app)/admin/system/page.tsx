import { getSystemStatus } from '@/libs/dal/admin/tasks'
import { adminMetadata } from '@/libs/metadata'
import { Box, Flex, Text } from '@chakra-ui/react'
import { guardAdminPage } from '../_components/guard'
import { Page, panel, presentation } from '../_components/ui'

export const generateMetadata = () => adminMetadata('system')

export default async function System() {
  await guardAdminPage()
  const { healthy, oauth, comments, cleanup } = await getSystemStatus()
  const { t, date, status } = await presentation()
  const details = {
    oauth: oauth.length
      ? oauth.map((id) => (id === 'github' ? 'GitHub' : 'Google')).join(' · ')
      : status('disabled'),
    comments: t(`system.${comments}`),
    database: status(healthy ? 'healthy' : 'offline'),
    cleanup: cleanup ? (
      <>
        {status(cleanup.status)} {date(cleanup.at)}
      </>
    ) : (
      status('unknown')
    )
  }
  return (
    <Page section="system" asOf={new Date()}>
      <Box {...panel} as="dl" divideY="1px">
        {Object.entries(details).map(([key, value]) => (
          <Flex
            wrap="wrap"
            key={key}
            gap="2"
            justify="space-between"
            p="5"
            fontSize="sm"
          >
            <Text as="dt" color="fg.muted">
              {t(`system.${key}`)}
            </Text>
            <Box as="dd">{value}</Box>
          </Flex>
        ))}
      </Box>
    </Page>
  )
}
