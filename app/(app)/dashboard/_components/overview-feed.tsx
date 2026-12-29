import { commentLink } from '@/libs/comments/shared'
import { getActivity, type ActivityFilter } from '@/libs/dal/dashboard'
import { Link } from '@/libs/navigation'
import { getDisplayNameByLanguageID } from '@/libs/shiki/languages'
import { formatRelativeTime } from '@/utils/formatter'
import {
  Avatar,
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  Stack,
  Text
} from '@chakra-ui/react'
import { getLocale, getTranslations } from 'next-intl/server'
import { overviewLink } from './overview-link'

const colors = ['teal.500', 'blue.400', 'yellow.400', 'purple.400', 'gray.500']
export async function Languages({
  languages
}: {
  languages: { lang: string; count: number }[]
}) {
  const t = await getTranslations('dashboard.overview')
  const total = languages.reduce((sum, l) => sum + l.count, 0)
  const top = languages
    .slice(0, 5)
    .map((l) => ({ label: getDisplayNameByLanguageID(l.lang), count: l.count }))
  if (languages.length > 5)
    top[4] = {
      label: t('other'),
      count: languages.slice(4).reduce((sum, l) => sum + l.count, 0)
    }
  return (
    <Stack
      gap="4"
      bg="bg.panel"
      borderWidth="1px"
      rounded="xl"
      p={{ base: '4', md: '5' }}
    >
      <Flex align="center" justify="space-between">
        <Heading as="h2" size="md">
          {t('languages')}
        </Heading>
        <Badge>{t('files', { count: total })}</Badge>
      </Flex>
      {!total ? (
        <Text textAlign="center" py="8" color="fg.muted" fontSize="sm">
          {t('noFiles')}
        </Text>
      ) : (
        <>
          <Flex rounded="full" overflow="hidden" gap="2px" h="2.5" aria-hidden>
            {top.map((row, i) => (
              <Box key={i} bg={colors[i]} flex={row.count} />
            ))}
          </Flex>
          <Stack gap="4" mt="2">
            {top.map(({ label, count }, i) => (
              <Flex key={i} align="center" gap="2" fontSize="sm">
                <Box boxSize="2.5" flexShrink="0" rounded="sm" bg={colors[i]} />
                <Text truncate flex="1" fontWeight="medium">
                  {label}
                </Text>
                <Text color="fg.muted" fontSize="xs">
                  {t('files', { count })}
                </Text>
                <Text
                  color="fg.muted"
                  textAlign="end"
                  fontVariantNumeric="tabular-nums"
                  w="12"
                >
                  {Math.round((count * 100) / total)}%
                </Text>
              </Flex>
            ))}
          </Stack>
        </>
      )}
    </Stack>
  )
}

export async function Activity({
  filter,
  page
}: {
  filter: ActivityFilter
  page: number
}) {
  const [feed, t, locale] = await Promise.all([
    getActivity(filter),
    getTranslations('dashboard.overview'),
    getLocale()
  ])
  if (!feed) return null
  const current = !feed.builtin && filter === 'open' ? 'all' : filter
  return (
    <Stack
      id="activity"
      scrollMarginTop="24"
      rounded="xl"
      bg="bg.panel"
      borderWidth="1px"
      p={{ base: '4', md: '5' }}
      gap="3"
    >
      <Flex align="center" justify="space-between" gap="2" wrap="wrap">
        <Heading as="h2" size="md">
          <Link href="/dashboard/notifications">{t('activity')}</Link>
        </Heading>
        <Flex bg="bg.subtle" rounded="lg" p="0.5" borderWidth="1px">
          {(['all', 'unread', 'open'] as const).map((f) =>
            f === 'open' && !feed.builtin ? null : (
              <Button
                key={f}
                asChild
                size="xs"
                px="2"
                variant={f === current ? 'subtle' : 'ghost'}
                colorPalette={f === current ? 'teal' : 'gray'}
                rounded="md"
              >
                <Link
                  scroll={false}
                  aria-current={current === f ? 'page' : undefined}
                  href={overviewLink(page, f)}
                >
                  {t(f)}
                </Link>
              </Button>
            )
          )}
        </Flex>
      </Flex>
      <Stack divideY="1px" gap="0">
        {!feed.items.length && (
          <Text py="8" color="fg.muted" fontSize="sm" textAlign="center">
            {t('noActivity')}
          </Text>
        )}
        {feed.items.map((item) => {
          const { lineStart, lineEnd } = item.comment
          const lines = lineStart
            ? ':' +
              lineStart +
              (lineEnd && lineEnd !== lineStart ? '–' + lineEnd : '')
            : ''
          return (
            <Flex
              key={item.commentId}
              asChild
              gap="2.5"
              py="3"
              _hover={{ bg: 'bg.subtle' }}
            >
              <Link href={commentLink(item.pasteId, item.commentId)}>
                <Avatar.Root size="xs">
                  <Avatar.Fallback name={item.name} />
                  {item.avatar && <Avatar.Image src={item.avatar} />}
                </Avatar.Root>
                <Stack gap="1" flex="1" minW="0" fontSize="sm">
                  <Text truncate>
                    {!item.read && (
                      <Box
                        as="span"
                        display="inline-block"
                        boxSize="1.5"
                        rounded="full"
                        bg="teal.500"
                        me="1.5"
                        aria-label={t('unread')}
                      />
                    )}
                    <Text as="span" fontWeight="semibold">
                      {item.name}
                    </Text>{' '}
                    <Text as="span" color="fg.muted">
                      {t(item.type)}
                    </Text>{' '}
                    <Text as="span" color="teal.fg">
                      {item.title || t('untitled')}
                    </Text>
                  </Text>
                  <Text lineClamp={2} overflowWrap="anywhere">
                    {item.excerpt}
                  </Text>
                  <Flex align="center" gap="1.5" wrap="wrap">
                    <Badge
                      maxW="full"
                      fontFamily={item.targetFilename ? 'mono' : undefined}
                    >
                      <Text as="span" truncate>
                        {item.targetFilename || t('whole')}
                        {lines}
                      </Text>
                    </Badge>
                    {feed.builtin && item.unresolved && (
                      <Badge colorPalette="orange">{t('open')}</Badge>
                    )}
                    <Text as="span" fontSize="xs" color="fg.muted" ms="auto">
                      {formatRelativeTime(item.createdAt, {
                        locale,
                        now: new Date(feed.now)
                      })}
                    </Text>
                  </Flex>
                </Stack>
              </Link>
            </Flex>
          )
        })}
      </Stack>
    </Stack>
  )
}
