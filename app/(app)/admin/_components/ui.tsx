import { Link } from '@/libs/navigation'
import type { Search } from '@/libs/dal/admin/pagination'
import type messages from '@/messages/en.json'
import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  Stack,
  Text,
  Table
} from '@chakra-ui/react'
import { getLocale, getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { LuEye, LuArrowRight } from 'react-icons/lu'
import { IntlClientProvider } from '@/components/server-provider'
import { writesEnabled } from '@/libs/dal/admin/console'
import { getMessages } from 'next-intl/server'
import { RecordEditor } from './editor'
import { BatchScope } from './batch'

type Section = keyof typeof messages.metadata.admin
export type ListProps = { searchParams: Promise<Search> }
type TablePage = {
  filter: string
  filters: readonly string[]
  limit: number
  nextCursor: string | null
  hasCursor: boolean
  asOf: Date
}

export async function presentation() {
  const [t, locale] = await Promise.all([getTranslations('admin'), getLocale()])
  const format = new Intl.DateTimeFormat(locale, {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Shanghai'
  })
  const date = (d: Date | null) => (d ? format.format(d) : '—')
  function status(key: keyof typeof messages.admin.status) {
    const palette = ['admin', 'active', 'live', 'healthy', 'success'].includes(
      key
    )
      ? 'teal'
      : [
            'suspended',
            'failed',
            'offline',
            'removed',
            'hidden',
            'thread'
          ].includes(key)
        ? 'orange'
        : 'gray'
    return (
      <Badge size="sm" colorPalette={palette} rounded="md">
        {t(`status.${key}`)}
      </Badge>
    )
  }
  return { t, date, status, locale }
}

export async function Page({
  section,
  asOf,
  children
}: {
  section: Section
  asOf: Date
  children: ReactNode
}) {
  const [{ t, date }, meta] = await Promise.all([
    presentation(),
    getTranslations('metadata.admin')
  ])
  return (
    <Stack gap={{ base: '4', md: '6' }} data-admin-section={section}>
      <Box>
        <Flex align="center" gap="3" mb="1.5">
          <Heading
            as="h1"
            fontSize={{ base: '2xl', md: '3xl' }}
            letterSpacing="tight"
            lineHeight="1.3"
          >
            {meta(`${section}.title`)}
          </Heading>
          {(section === 'overview' || !writesEnabled(section)) && (
            <Badge colorPalette="teal" variant="subtle" rounded="full" px="2">
              <LuEye />
              {t('readonly')}
            </Badge>
          )}
        </Flex>
        {section !== 'system' && (
          <Text color="fg.muted" fontSize="sm">
            {section === 'overview'
              ? t('asOf', { time: date(asOf) })
              : meta(`${section}.description`)}
          </Text>
        )}
      </Box>
      {children}
      {section !== 'overview' && (
        <Text fontSize="xs" color="fg.muted">
          {t('asOf', { time: date(asOf) })}
        </Text>
      )}
    </Stack>
  )
}

export const panel = {
  borderWidth: '1px',
  borderColor: 'border',
  bg: 'bg.panel',
  rounded: 'xl'
} as const

export async function Records({
  section,
  page,
  columns,
  rows
}: {
  section: Exclude<Section, 'overview' | 'system'>
  page: TablePage & { items: { id: string | bigint; deletedAt: Date | null }[] }
  columns: (keyof typeof messages.admin.columns)[]
  rows: ReactNode[][]
}) {
  const t = await getTranslations('admin')
  const editable = writesEnabled(section)
  const [locale, messages] = await Promise.all([getLocale(), getMessages()])
  const headers = editable ? [...columns, 'actions' as const] : columns
  function link(filter: string, cursor?: string) {
    const query = new URLSearchParams({ filter })
    if (page.limit !== 25) query.set('limit', String(page.limit))
    if (cursor) query.set('cursor', cursor)
    return '/admin/' + section + '?' + query
  }
  return (
    <IntlClientProvider
      locale={locale}
      messages={{
        admin: {
          edit: messages.admin.edit,
          status: messages.admin.status,
          ops: messages.admin.ops
        }
      }}
    >
      <Page section={section} asOf={page.asOf}>
        {editable && section === 'announcements' && (
          <Box>
            <RecordEditor area={section} />
          </Box>
        )}
        <Flex as="nav" aria-label={t('filters')} gap="1" wrap="wrap">
          {page.filters.map((f) => (
            <Button
              asChild
              size="sm"
              rounded="full"
              key={f}
              variant={page.filter === f ? 'subtle' : 'ghost'}
              colorPalette={page.filter === f ? 'teal' : 'gray'}
            >
              <Link
                href={link(f)}
                aria-current={page.filter === f ? 'page' : undefined}
              >
                {t(`status.${f}`)}
              </Link>
            </Button>
          ))}
        </Flex>
        <BatchScope
          enabled={section === 'pastes' && editable}
          key={page.filter + page.asOf.toISOString()}
        >
          <Box {...panel} overflowX="auto">
            {rows.length === 0 ? (
              <Text py="12" textAlign="center" color="fg.muted">
                {t('empty')}
              </Text>
            ) : (
              <Table.Root
                native
                unstyled
                className="block w-full text-sm xl:table xl:table-auto xl:min-w-max xl:whitespace-nowrap"
              >
                <thead className="hidden bg-muted/60 text-muted-foreground xl:table-header-group">
                  <tr>
                    {headers.map((col) => (
                      <th
                        className="px-4 py-3 text-start text-xs font-medium"
                        scope="col"
                        key={col}
                      >
                        {t(`columns.${col}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="block divide-y divide-border xl:table-row-group">
                  {rows.map((cells, i) => (
                    <tr
                      key={String(page.items[i].id)}
                      className="block space-y-2 p-4 xl:table-row xl:space-y-0 xl:p-0"
                    >
                      {headers.map((column, j) => (
                        <td
                          key={column}
                          className="flex items-center justify-between gap-4 [overflow-wrap:anywhere] xl:table-cell xl:px-4 xl:py-4"
                        >
                          <span
                            aria-hidden
                            className="shrink-0 text-xs text-muted-foreground xl:hidden"
                          >
                            {t(`columns.${column}`)}
                          </span>
                          <div className="min-w-0 text-right xl:text-left">
                            {column === 'actions' ? (
                              (section === 'users' ||
                                section === 'announcements') &&
                              page.items[i].deletedAt ? (
                                '—'
                              ) : (
                                <RecordEditor
                                  area={section}
                                  id={String(page.items[i].id)}
                                />
                              )
                            ) : (
                              cells[j]
                            )}
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </Table.Root>
            )}
          </Box>
        </BatchScope>
        <Flex justify="space-between">
          {page.hasCursor && (
            <Button asChild size="sm" variant="outline">
              <Link href={link(page.filter)}>{t('first')}</Link>
            </Button>
          )}
          {page.nextCursor && (
            <Button asChild ml="auto" size="sm" variant="subtle">
              <Link href={link(page.filter, page.nextCursor)}>
                {t('next')}
                <LuArrowRight />
              </Link>
            </Button>
          )}
        </Flex>
      </Page>
    </IntlClientProvider>
  )
}
