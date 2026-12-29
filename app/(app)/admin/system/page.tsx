import { IntlClientProvider } from '@/components/server-provider'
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
import { getMessages } from 'next-intl/server'
import { guardAdminPage } from '../_components/guard'
import { Page, panel, presentation } from '../_components/ui'
import { CaptchaPanel } from './captcha'
import { MailPanel } from './mail'
import { resolveHitokotoApiUrl } from '@/libs/hitokoto'
import { CleanupButton, RetryPanel, DisplayPanel } from './operations'

export const generateMetadata = () => adminMetadata('system')
export default async function System() {
  await guardAdminPage()
  const {
    healthy,
    oauth,
    comments,
    cleanup,
    requests,
    display,
    mail,
    captcha
  } = await getSystemStatus()
  const { t, date, status, locale } = await presentation()
  const { admin } = await getMessages()
  const editable = healthy && writesEnabled('system')
  const details = {
    oauth: oauth.length
      ? oauth.map((id) => (id === 'github' ? 'GitHub' : 'Google')).join(' · ')
      : status('disabled'),
    comments: t(`system.${comments}`),
    database: status(healthy ? 'healthy' : 'offline')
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
    <IntlClientProvider
      locale={locale}
      messages={{ admin: { ops: admin.ops, edit: admin.edit } }}
    >
      <Page section="system" asOf={new Date()}>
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
        {mail ? (
          <MailPanel
            key={'mail-' + mail.version}
            {...mail}
            editable={editable}
          />
        ) : (
          <Text color="fg.warning">{t('ops.mailUnavailable')}</Text>
        )}
        {captcha ? (
          <CaptchaPanel
            key={'captcha-' + captcha.version}
            {...captcha}
            editable={editable}
          />
        ) : (
          <Text color="fg.warning">{t('ops.captchaUnavailable')}</Text>
        )}
        {display ? (
          <DisplayPanel
            key={display.version}
            {...display}
            editable={editable}
            quotesAvailable={!!resolveHitokotoApiUrl()}
          />
        ) : (
          <Text color="fg.warning">{t('ops.displayUnavailable')}</Text>
        )}
        {editable && <RetryPanel requests={requests} />}
      </Page>
    </IntlClientProvider>
  )
}
