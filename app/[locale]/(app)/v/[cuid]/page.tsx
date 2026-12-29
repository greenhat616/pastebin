import { Avatar } from '@/components/ui/avatar'
import { Tag } from '@/components/ui/tag'
import { PasteType } from '@/enums/paste'
import { getCurrentSession } from '@/libs/dal/auth'
import {
  getPasteRevisions,
  getVisibleRenderedPaste,
  type CachedRenderedPaste
} from '@/libs/dal/paste'
import { getDisplayNameByLanguageID } from '@/libs/shiki/languages'
import { formatDateTime, formatRelativeTime } from '@/utils/formatter'
import { Box, Flex, Heading, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { getLocale, getTimeZone } from 'next-intl/server'
import { notFound } from 'next/navigation'
import CodePreview from './_components/CodePreview'
import CodePreviewIntlProvider from './_components/CodePreviewIntlProvider'
import PasteDetailWorkbench, {
  DetailHeaderActions
} from './_components/PasteDetailWorkbench'

type Props = {
  params: Promise<{ cuid: string }>
}

function SnippetDetailHeader({
  data,
  timeZone,
  locale
}: {
  data: CachedRenderedPaste
  timeZone: string
  locale: string
}) {
  const t = useTranslations('code-preview')
  const isGist = data.type === PasteType.Gist || data.currentVersion > 1
  const shortId = data.id.slice(0, 8)
  const displayTitle = data.title
    ? data.title
    : isGist
      ? t('untitled_gist')
      : t('untitled', { id: shortId })

  return (
    <Box mb="5" pb="4" borderBottomWidth="1px" borderColor="border">
      <Flex
        align={{ base: 'flex-start', md: 'center' }}
        justify="space-between"
        direction={{ base: 'column', md: 'row' }}
        gap="3"
        mb="2.5"
      >
        <Flex align="center" wrap="wrap" gap="2.5" minW="0">
          <Heading
            as="h1"
            size="xl"
            fontWeight="bold"
            letterSpacing="-0.02em"
            color={data.title ? 'fg' : 'fg.muted'}
          >
            {displayTitle}
          </Heading>
          {isGist && (
            <>
              <Tag colorPalette="teal" size="sm">
                {t('gist_badge')}
              </Tag>
              <Tag colorPalette="teal" size="sm" fontFamily="mono">
                v{data.currentVersion}
              </Tag>
            </>
          )}
          <Tag size="sm" fontFamily="mono">
            {getDisplayNameByLanguageID(data.syntax || 'text')}
          </Tag>
        </Flex>

        <CodePreviewIntlProvider>
          <DetailHeaderActions pasteId={data.id} />
        </CodePreviewIntlProvider>
      </Flex>

      {data.description && (
        <Text fontSize="sm" color="fg.muted" mb="3" maxW="3xl">
          {data.description}
        </Text>
      )}

      <Flex align="center" wrap="wrap" gap="3" fontSize="xs" color="fg.muted">
        <Flex align="center" gap="2" color="fg">
          <Avatar
            size="xs"
            name={data.poster}
            src={data.authorAvatarUrl}
            draggable={false}
          />
          <Text as="span" fontWeight="semibold">
            {data.poster}
          </Text>
        </Flex>
        <Text as="span" color="fg.subtle">
          ·
        </Text>
        <Text as="span">
          {t('info.posted_at', {
            time: formatDateTime(data.createdAt, {
              timeZone,
              locale
            })
          })}
        </Text>
        <Text as="span" color="fg.subtle">
          ·
        </Text>
        <Text as="span">
          {t('info.expiration', {
            expiration: data.expiredAt
              ? formatRelativeTime(data.expiredAt, { locale })
              : t('info.expiration_never')
          })}
        </Text>
      </Flex>
    </Box>
  )
}

export default async function View(props: Props) {
  const [{ cuid }, locale, session] = await Promise.all([
    props.params,
    getLocale(),
    getCurrentSession()
  ])
  const [timeZone, data] = await Promise.all([
    getTimeZone({ locale }),
    getVisibleRenderedPaste(cuid)
  ])
  if (!data) notFound()

  const isOwner = Boolean(
    session?.user?.id && data.userId && session.user.id === data.userId
  )
  const isGistOrVersioned =
    data.type === PasteType.Gist || data.currentVersion > 1
  const revisions =
    isGistOrVersioned || isOwner ? await getPasteRevisions(cuid) : []

  return (
    <div>
      <SnippetDetailHeader data={data} locale={locale} timeZone={timeZone} />
      <CodePreviewIntlProvider>
        <PasteDetailWorkbench
          paste={data}
          revisions={revisions}
          isOwner={isOwner}
          locale={locale}
        >
          <CodePreview content={data.rawContent} language={data.syntax}>
            <div
              dangerouslySetInnerHTML={{
                __html: data.renderedHtml
              }}
            />
          </CodePreview>
        </PasteDetailWorkbench>
      </CodePreviewIntlProvider>
    </div>
  )
}
