import { getAdminOverview } from '@/libs/dal/admin/overview'
import { adminMetadata } from '@/libs/metadata'
import { Link } from '@/libs/navigation'
import { Box, Flex, Heading, SimpleGrid, Stack, Text } from '@chakra-ui/react'
import {
  LuActivity,
  LuArrowUpRight,
  LuChartColumn,
  LuClock3,
  LuFiles,
  LuHistory,
  LuMegaphone,
  LuMessageSquareOff,
  LuUserRoundMinus,
  LuUsersRound
} from 'react-icons/lu'
import { guardAdminPage } from './_components/guard'
import { Page, panel, presentation } from './_components/ui'

export const generateMetadata = () => adminMetadata('overview')

export default async function Overview() {
  await guardAdminPage()
  const data = await getAdminOverview()
  const { users, pastes, trend, recent, created, comments, cap } = data
  const { t, locale } = await presentation()
  const clock = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  })
  const day = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Shanghai',
    month: 'numeric',
    day: 'numeric'
  })
  const count = (n: number) => n.toLocaleString(locale)
  const active = pastes.snippets + pastes.gists
  const peak = Math.max(1, ...trend.flatMap((d) => [d.pastes, d.comments]))
  const maximum = Math.ceil(peak / 3) * 3
  const metrics = [
    {
      label: t('overview.active'),
      icon: LuFiles,
      value: active,
      detail: [
        [t('overview.normal'), count(pastes.snippets)],
        ['Gist', count(pastes.gists)]
      ]
    },
    {
      label: t('overview.users'),
      icon: LuUsersRound,
      value: users.total,
      detail: [
        [t('overview.admins'), count(users.admins)],
        [t('overview.suspended'), count(users.suspended)]
      ]
    },
    {
      label: t('overview.created'),
      icon: LuActivity,
      value: created + comments,
      detail: [
        [t('columns.snippet'), count(created)],
        [t('overview.comments'), count(comments)]
      ]
    },
    {
      label: t('overview.expired'),
      icon: LuClock3,
      value: pastes.expired,
      detail: [[t('overview.soon'), count(pastes.soon)]]
    }
  ]
  const links = [
    {
      href: 'users?filter=suspended',
      icon: LuUserRoundMinus,
      label: t('overview.banned')
    },
    {
      href: 'pastes?filter=expired',
      icon: LuClock3,
      label: t('overview.expiredLink')
    },
    {
      href: 'comments?filter=hidden',
      icon: LuMessageSquareOff,
      label: t('overview.hidden')
    },
    {
      href: 'announcements?filter=live',
      icon: LuMegaphone,
      label: t('overview.live')
    }
  ]
  const columns = { base: 2, lg: 4 }
  return (
    <Page section="overview" asOf={data.asOf}>
      <Flex>
        <Text color="teal.fg" fontSize="xs" fontWeight="medium">
          {t(
            data.scheduled
              ? 'ops.snapshot'
              : Math.max(users.sample, pastes.sample, created, comments) >= cap
                ? 'ops.sample'
                : 'ops.live'
          )}
        </Text>
      </Flex>
      <SimpleGrid columns={columns} gap={{ base: '3', lg: '4' }}>
        {metrics.map(({ label, value, icon: Icon, detail }) => (
          <Box key={label} {...panel} p={{ base: '3.5', lg: '5' }}>
            <Flex
              align="center"
              gap="1"
              justify="space-between"
              color="fg.muted"
              fontSize="sm"
            >
              <span>{label}</span>
              <Icon aria-hidden />
            </Flex>
            <Text
              fontWeight="semibold"
              fontSize={{ base: '2xl', lg: '3xl' }}
              letterSpacing="tight"
              my="2"
              fontVariantNumeric="tabular-nums"
            >
              {count(value)}
            </Text>
            <Flex
              wrap="wrap"
              fontSize="xs"
              color="fg.muted"
              columnGap="3"
              rowGap="1"
            >
              {detail.map(([name, n]) => (
                <span key={name}>
                  {name}{' '}
                  <Box as="span" color="teal.fg" fontWeight="semibold">
                    {n}
                  </Box>
                </span>
              ))}
            </Flex>
          </Box>
        ))}
      </SimpleGrid>
      {!data.scheduled &&
        Math.max(users.sample, pastes.sample, created, comments) >= cap && (
          <Text fontSize="xs" color="fg.muted">
            {t('overview.sample', { cap: count(cap) })}
          </Text>
        )}
      <Stack gap="3">
        <Heading as="h2" size="md">
          {t('overview.shortcuts')}
        </Heading>
        <SimpleGrid columns={columns} gap={{ base: '3', lg: '4' }}>
          {links.map(({ href, icon: Icon, label }) => (
            <Flex
              asChild
              key={href}
              {...panel}
              align="center"
              gap={{ base: '2', lg: '3' }}
              p={{ base: '2.5', lg: '3.5' }}
              _hover={{ borderColor: 'teal.emphasized', bg: 'bg.subtle' }}
              transition="background 150ms, border-color 150ms"
            >
              <Link href={'/admin/' + href}>
                <Flex
                  rounded="lg"
                  bg="teal.subtle"
                  color="teal.fg"
                  boxSize="8"
                  flexShrink="0"
                  align="center"
                  justify="center"
                >
                  <Icon aria-hidden />
                </Flex>
                <Text fontSize={{ base: 'xs', lg: 'sm' }} fontWeight="medium">
                  {label}
                </Text>
                <Box ml="auto" color="fg.muted">
                  <LuArrowUpRight aria-hidden />
                </Box>
              </Link>
            </Flex>
          ))}
        </SimpleGrid>
      </Stack>
      <SimpleGrid columns={{ base: 1, lg: 2 }} gap="4">
        <Box {...panel} p="5">
          <Heading
            as="h2"
            size="md"
            display="flex"
            alignItems="center"
            gap="2"
            mb="3"
          >
            <LuHistory />
            {t('overview.audit')}
          </Heading>
          {recent.length === 0 ? (
            <Text fontSize="sm" textAlign="center" py="16" color="fg.muted">
              {t('overview.empty')}
            </Text>
          ) : (
            <Box as="ol" divideY="1px">
              {recent.map((row) => (
                <Flex
                  key={row.id.toString()}
                  as="li"
                  align="center"
                  gap="2.5"
                  py="3"
                >
                  <Box boxSize="1.5" rounded="full" bg="teal.solid" />
                  <Text fontSize="sm">{t(`audit.${row.action}`)}</Text>
                  <Text
                    as="time"
                    ml="auto"
                    color="fg.muted"
                    fontSize="xs"
                    fontVariantNumeric="tabular-nums"
                  >
                    {clock.format(row.createdAt)}
                  </Text>
                </Flex>
              ))}
            </Box>
          )}
        </Box>
        <Stack {...panel} p="5" gap="4">
          <Flex align="center" wrap="wrap" gap="3" justify="space-between">
            <Heading
              as="h2"
              size="md"
              display="flex"
              alignItems="center"
              gap="2"
            >
              <LuChartColumn />
              {t('overview.trend')}
            </Heading>
            <Flex fontSize="xs" gap="3" color="fg.muted">
              <Flex gap="1.5" align="center">
                <Box boxSize="2" rounded="xs" bg="teal.solid" />
                {t('columns.snippet')}
              </Flex>
              <Flex gap="1.5" align="center">
                <Box boxSize="2" rounded="xs" bg="fg.subtle" />
                {t('overview.comments')}
              </Flex>
            </Flex>
          </Flex>
          <Flex align="end" flex="1" position="relative" minH="40" ml="8">
            {[0, 1, 2, 3].map((n) => (
              <Box
                key={n}
                aria-hidden
                position="absolute"
                bottom={`calc(24px + ${n * 40}px)`}
                left="0"
                right="0"
                borderTopWidth="1px"
                borderStyle="dashed"
                borderColor="border"
              >
                <Text
                  position="absolute"
                  right="calc(100% + 6px)"
                  top="-8px"
                  lineHeight="16px"
                  color="fg.muted"
                  fontSize="xs"
                >
                  {count((n * maximum) / 3)}
                </Text>
              </Box>
            ))}
            {trend.map((d) => {
              const label = day.format(d.date)
              const desc =
                label +
                ' · ' +
                t('columns.snippet') +
                ' ' +
                count(d.pastes) +
                ' · ' +
                t('overview.comments') +
                ' ' +
                count(d.comments)
              return (
                <Stack
                  key={label}
                  flex="1"
                  gap="2"
                  align="center"
                  position="relative"
                  title={desc}
                  aria-label={desc}
                  role="img"
                >
                  <Flex gap="1" align="end" h="120px">
                    {[d.pastes, d.comments].map((n, i) => (
                      <Box
                        key={i}
                        w={{ base: '2.5', sm: '3.5', lg: '3' }}
                        roundedTop="sm"
                        bg={i === 0 ? 'teal.solid' : 'fg.subtle'}
                        h={n ? Math.max(2, (120 * n) / maximum) + 'px' : '0'}
                      />
                    ))}
                  </Flex>
                  <Text fontSize="xs" color="fg.muted" lineHeight="16px">
                    {label}
                  </Text>
                </Stack>
              )
            })}
          </Flex>
          <Text fontSize="xs" color="fg.muted">
            {t('overview.trendInfo')}
          </Text>
        </Stack>
      </SimpleGrid>
    </Page>
  )
}
