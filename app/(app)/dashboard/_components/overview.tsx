import { IntlClientProvider } from '@/components/server-provider'
import { getMessages } from 'next-intl/server'
import Weather from './weather'
import { PasteType } from '@/enums/paste'
import {
  type getDashboard,
  type ActivityFilter,
  pageSize
} from '@/libs/dal/dashboard'
import { Link } from '@/libs/navigation'
import { getDisplayNameByLanguageID } from '@/libs/shiki/languages'
import { formatRelativeTime, formatDateTime } from '@/utils/formatter'
import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  SimpleGrid,
  Stack,
  Text
} from '@chakra-ui/react'
import { getTranslations, getTimeZone, getLocale } from 'next-intl/server'
import type { ReactNode } from 'react'
import {
  HiOutlineClock,
  HiOutlineChatBubbleLeft,
  HiOutlineDocument,
  HiOutlineShieldCheck
} from 'react-icons/hi2'
import { CreateButton, RowActions } from './overview-actions'
import { overviewLink } from './overview-link'

type Props = {
  data: NonNullable<Awaited<ReturnType<typeof getDashboard>>>
  page: number
  filter: ActivityFilter
}

function Metric({
  label,
  icon,
  value,
  unit,
  alert,
  children
}: {
  label: string
  icon: ReactNode
  value: number
  unit?: string
  alert?: boolean
  children: ReactNode
}) {
  return (
    <Stack
      minW="0"
      p={{ base: '3', lg: '4', xl: '5' }}
      gap="2"
      rounded="xl"
      bg="bg.panel"
      borderWidth="1px"
      borderColor={alert ? 'orange.muted' : 'border'}
    >
      <Flex justify="space-between" align="center" gap="1" color="fg.muted">
        <Text fontSize={{ base: 'xs', md: 'sm' }} fontWeight="medium">
          {label}
        </Text>
        <Box color={alert ? 'orange.fg' : undefined}>{icon}</Box>
      </Flex>
      <Flex gap="1.5" align="baseline">
        <Heading
          as="p"
          size="3xl"
          fontVariantNumeric="tabular-nums"
          color={alert ? 'orange.fg' : 'fg'}
        >
          {value}
        </Heading>
        {unit && (
          <Text fontSize="xs" color="fg.muted">
            {unit}
          </Text>
        )}
      </Flex>
      <Flex
        mt="auto"
        align="center"
        wrap="wrap"
        columnGap="2"
        rowGap="1"
        fontSize="xs"
        color="fg.muted"
      >
        {children}
      </Flex>
    </Stack>
  )
}

export async function Metrics({ data, page, filter }: Props) {
  const [t, locale, timeZone] = await Promise.all([
    getTranslations('dashboard.overview'),
    getLocale(),
    getTimeZone()
  ])
  const { credentials, simple, gists, soon, unread, pending, name, now } = data
  const clock = formatDateTime(now, { timeZone }).slice(11, 16)
  const hour = Number(clock.slice(0, 2))
  const hello = t(
    hour < 5 || hour >= 23
      ? 'late'
      : hour < 12
        ? 'morning'
        : hour < 18
          ? 'afternoon'
          : 'evening'
  )
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: 'full',
    timeZone
  }).format(now)
  const methods = credentials.oauth.map((p) =>
    p === 'github' ? 'GitHub' : p === 'google' ? 'Google' : p
  )
  if (credentials.password) methods.push(t('password'))
  if (credentials.passkeys) methods.unshift('Passkey ' + credentials.passkeys)
  return (
    <>
      <Flex
        direction={{ base: 'column', lg: 'row' }}
        align={{ lg: 'center' }}
        justify="space-between"
        gap={credentials.weather ? '3' : '0'}
      >
        <Stack minW="0" gap="1">
          <Text fontSize="sm" color="fg.muted">
            {date} · {clock}
          </Text>
          <Heading
            as="h1"
            size={{ base: '2xl', md: '3xl' }}
            overflowWrap="anywhere"
          >
            {name ? t('greeting', { hello, name }) : hello}
          </Heading>
          {(soon > 0 || unread > 0) && (
            <Text color="fg.muted" fontSize="sm">
              {t('summary', { soon, unread })}
            </Text>
          )}
        </Stack>
        {credentials.weather && (
          <IntlClientProvider
            locale={locale}
            messages={{
              dashboard: { weather: (await getMessages()).dashboard.weather }
            }}
          >
            <Weather account={credentials.weather} />
          </IntlClientProvider>
        )}
      </Flex>
      <SimpleGrid columns={{ base: 2, xl: 4 }} gap={{ base: '3', md: '4' }}>
        <Metric
          label={t('active')}
          icon={<HiOutlineDocument />}
          value={simple + gists}
        >
          <Link href="/dashboard/snippets">
            {t('simple')}{' '}
            <Text as="span" fontWeight="bold" color="teal.fg">
              {simple}
            </Text>
            　Gist{' '}
            <Text as="span" fontWeight="bold" color="teal.fg">
              {gists}
            </Text>
          </Link>
        </Metric>
        <Metric
          label={t('soon')}
          icon={<HiOutlineClock />}
          value={soon}
          alert={soon > 0}
        >
          {(page > 0 || soon > 0) && (
            <Text
              asChild
              color={soon ? 'orange.fg' : 'fg.muted'}
              fontWeight="semibold"
            >
              <Link scroll={false} href={overviewLink(page ? 0 : 1, filter)}>
                {page ? t('reset') : t('filter')} →
              </Link>
            </Text>
          )}
        </Metric>
        <Metric
          label={t('inbox')}
          icon={<HiOutlineChatBubbleLeft />}
          value={unread}
          unit={t('unreadLabel')}
        >
          {pending !== null ? (
            <Link href={overviewLink(page, 'open') + '#activity'}>
              {t('discussions', { count: pending })}
            </Link>
          ) : (
            <Link href="/dashboard/notifications">{t('allSnippets')} →</Link>
          )}
        </Metric>
        <Metric
          label={t('security')}
          icon={<HiOutlineShieldCheck color="var(--chakra-colors-teal-fg)" />}
          value={credentials.total}
          unit={t('credentials', { count: credentials.total })}
        >
          <Text overflowWrap="anywhere">{methods.join(' · ')}</Text>
          <Text asChild color="teal.fg" ms="auto" fontWeight="semibold">
            <Link href="/dashboard/settings">{t('settings')} →</Link>
          </Text>
        </Metric>
      </SimpleGrid>
    </>
  )
}

export async function Recent({ data, page, filter }: Props) {
  const [t, locale, timeZone] = await Promise.all([
    getTranslations('dashboard.overview'),
    getLocale(),
    getTimeZone()
  ])
  const { recent, simple, gists, soon, until } = data
  const now = new Date(data.now)
  const empty = !simple && !gists
  const relative = (date: number) => formatRelativeTime(date, { locale, now })
  return (
    <Stack gap="3">
      <Flex align="center" gap="2" justify="space-between" wrap="wrap">
        <Heading as="h2" size="lg">
          {page ? t('soon') : t('recent')}
        </Heading>
        <Flex
          gap={{ base: '2', md: '4' }}
          align="center"
          fontSize="sm"
          color="fg.muted"
        >
          {!empty && <CreateButton />}
          {page ? (
            <Link href={overviewLink(0, filter)} scroll={false}>
              {t('reset')} ×
            </Link>
          ) : (
            <Link href="/dashboard/snippets">{t('allSnippets')} →</Link>
          )}
        </Flex>
      </Flex>
      <Stack rounded="xl" bg="bg.panel" borderWidth="1px" divideY="1px" gap="0">
        {!recent.length && (
          <Stack align="center" py="12" px="4" gap="3" textAlign="center">
            <Heading size="md">{page ? t('noDue') : t('noSnippets')}</Heading>
            {empty && (
              <>
                <Text color="fg.muted" fontSize="sm">
                  {t('emptyHint')}
                </Text>
                <CreateButton />
              </>
            )}
          </Stack>
        )}
        {recent.map((item) => {
          const gist = item.type === PasteType.Gist
          const due = item.expires !== null && item.expires <= until
          const expiry =
            item.expires === null
              ? t('never')
              : t('expires', { time: relative(item.expires) })
          return (
            <Flex
              key={item.id}
              gap="3"
              p="4"
              px={{ base: '4', md: '5' }}
              align={{ base: 'start', lg: 'center' }}
              direction={{ base: 'column', lg: 'row' }}
              justify="space-between"
              _hover={{ bg: 'bg.subtle' }}
              _first={{ roundedTop: 'xl' }}
              _last={{ roundedBottom: 'xl' }}
            >
              <Stack minW="0" maxW="full" gap="1.5">
                <Flex wrap="wrap" align="center" gap="1.5">
                  <Text
                    asChild
                    truncate
                    fontSize="sm"
                    fontWeight="semibold"
                    _hover={{ color: 'teal.fg' }}
                  >
                    <Link title={item.title} href={'/v/' + item.id}>
                      {item.title || t('untitled')}
                    </Link>
                  </Text>
                  {gist ? (
                    <>
                      <Badge colorPalette="teal">Gist</Badge>
                      <Badge colorPalette="teal">v{item.version}</Badge>
                    </>
                  ) : (
                    <Badge>{t('simple')}</Badge>
                  )}
                  <Badge fontFamily="mono" maxW="full" truncate>
                    {getDisplayNameByLanguageID(item.syntax)}
                    {item.files > 1
                      ? ' · ' + t('files', { count: item.files })
                      : ''}
                  </Badge>
                  {due && (
                    <Badge
                      colorPalette="orange"
                      title={formatDateTime(item.expires, { timeZone })}
                    >
                      {expiry}
                    </Badge>
                  )}
                </Flex>
                <Text fontSize="xs" color="fg.muted">
                  <Text as="span" fontFamily="mono">
                    #{item.id.slice(0, 8)}
                  </Text>
                  　·　{relative(item.created)}
                  {!due && '　·　' + expiry}
                </Text>
              </Stack>
              <RowActions
                id={item.id}
                gist={gist}
                expires={due ? item.expires : null}
              />
            </Flex>
          )
        })}
      </Stack>
      {page > 0 && (
        <Flex gap="3" justify="end">
          {page > 1 && (
            <Button asChild variant="ghost" size="sm">
              <Link scroll={false} href={overviewLink(page - 1, filter)}>
                {t('prev')}
              </Link>
            </Button>
          )}
          {page * pageSize < soon && (
            <Button asChild variant="ghost" size="sm">
              <Link scroll={false} href={overviewLink(page + 1, filter)}>
                {t('next')}
              </Link>
            </Button>
          )}
        </Flex>
      )}
    </Stack>
  )
}
