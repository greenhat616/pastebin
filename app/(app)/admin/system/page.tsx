import { Link } from '@/libs/navigation'
import { SystemPage } from './system-page'
import { writesEnabled } from '@/libs/dal/admin/console'
import { getSystemStatus } from '@/libs/dal/admin/tasks'
import { adminMetadata } from '@/libs/metadata'
import {
  Badge,
  Box,
  Flex,
  Heading,
  SimpleGrid,
  Stack,
  Text
} from '@chakra-ui/react'
import { guardAdminPage } from '../_components/guard'
import { panel, presentation } from '../_components/ui'
import { CleanupButton, RetryPanel } from './operations'

export const generateMetadata = () => adminMetadata('system')
export default async function System() {
  await guardAdminPage()
  const { healthy, oauth, comments, cleanup, requests, mail, captchaReady } =
    await getSystemStatus()
  const { t, date, status } = await presentation()
  const editable = healthy && writesEnabled('system')
  const details = {
    database: status(healthy ? 'healthy' : 'offline'),
    oauth: oauth.length
      ? oauth.map((id) => (id === 'github' ? 'GitHub' : 'Google')).join(' · ')
      : status('disabled'),
    comments: t(`system.${comments}`),
    mail: (
      <Link prefetch={false} href="/admin/system/mail">
        {t(
          mail.forcedOff
            ? 'ops.mailOff'
            : mail.ready
              ? 'ops.ready'
              : 'ops.unconfigured'
        )}{' '}
        · {t('system.configure')} →
      </Link>
    ),
    captcha: (
      <Link prefetch={false} href="/admin/system/captcha">
        {t(captchaReady ? 'ops.ready' : 'ops.unconfigured')} ·{' '}
        {t('system.configure')} →
      </Link>
    )
  }
  const state = cleanup?.status ?? 'unknown'
  const counts = [
    [t('ops.last'), cleanup ? date(cleanup.at) : t('ops.unknown')],
    [
      t('ops.deleted'),
      ['unknown', 'running'].includes(state) ? '—' : cleanup?.deleted
    ],
    [
      t('ops.batches'),
      ['unknown', 'running'].includes(state) ? '—' : cleanup?.batches
    ],
    [t('ops.code'), cleanup?.code ?? '—']
  ]
  return (
    <SystemPage active="status">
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

      <Stack {...panel} p="5" gap="4">
        <Flex justify="space-between" align="center" gap="3" wrap="wrap">
          <Flex gap="3" align="center">
            <Heading as="h2" size="md">
              {t('ops.title')}
            </Heading>
            <Badge
              colorPalette={
                state === 'finish'
                  ? 'teal'
                  : state === 'failed'
                    ? 'red'
                    : state === 'partial' || state === 'busy'
                      ? 'orange'
                      : 'gray'
              }
            >
              {t('ops.' + (state === 'partial' ? 'partialLabel' : state))}
            </Badge>
          </Flex>
          {editable && <CleanupButton />}
        </Flex>
        <Text color="fg.muted" fontSize="sm">
          {t('ops.hint')}
        </Text>
        <SimpleGrid columns={{ base: 2, lg: 4 }} gap="3">
          {counts.map(([label, value]) => (
            <Box key={label} p="3" rounded="lg" bg="bg.subtle">
              <Text fontSize="xs" color="fg.muted" mb="2">
                {label}
              </Text>
              <Text fontSize="sm" fontWeight="semibold">
                {value}
              </Text>
            </Box>
          ))}
        </SimpleGrid>
        {state === 'partial' && (
          <Text fontSize="sm" color="fg.warning">
            {t('ops.partial')}
          </Text>
        )}
      </Stack>
      {editable && <RetryPanel requests={requests} />}
    </SystemPage>
  )
}
