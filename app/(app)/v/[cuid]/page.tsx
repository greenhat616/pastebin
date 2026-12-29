import LineReview from '@/components/comments/LineReview'
import { commentId } from '@/libs/comments/validation'
import { CommentsSlot, builtinEnabled } from '@/libs/comments/providers'
import { Avatar } from '@/components/ui/avatar'
import { Tag } from '@/components/ui/tag'
import { PasteType } from '@/enums/paste'
import { getCurrentSession } from '@/libs/dal/auth'
import {
  getPasteRevisions,
  getVisiblePasteById,
  getVisibleRenderedPaste,
  type CachedRenderedPaste
} from '@/libs/dal/paste'
import { pasteMetadata } from '@/libs/metadata'
import { getDisplayNameByLanguageID } from '@/libs/shiki/languages'
import { formatDateTime, formatRelativeTime } from '@/utils/formatter'
import { Box, Flex, Heading, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { getLocale, getTimeZone, getTranslations } from 'next-intl/server'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import CodePreview from './_components/CodePreview'
import CodePreviewIntlProvider from './_components/CodePreviewIntlProvider'
import PasteDetailWorkbench, {
  DetailHeaderActions
} from './_components/PasteDetailWorkbench'

type Props = {
  searchParams?: Promise<{ comment?: string }>
  params: Promise<{ cuid: string }>
}

export async function generateMetadata({ params }: Props) {
  const { cuid } = await params
  return pasteMetadata(await getVisiblePasteById(cuid))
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
            {data.files.length > 1
              ? t('file_count', { count: data.files.length })
              : getDisplayNameByLanguageID(data.syntax || 'text')}
          </Tag>
        </Flex>

        <CodePreviewIntlProvider>
          <DetailHeaderActions />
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
  const target = !builtinEnabled()
    ? commentId.safeParse((await props.searchParams)?.comment).data
    : undefined
  const t = await getTranslations('comments')

  const isOwner = Boolean(
    session?.user?.id && data.userId && session.user.id === data.userId
  )
  const isGistOrVersioned =
    data.type === PasteType.Gist || data.currentVersion > 1
  const revisions =
    isGistOrVersioned || isOwner ? await getPasteRevisions(cuid) : []

  return (
    <div>
      {target && (
        <Text role="status" mb="3" bg="bg.subtle" p="3" rounded="md">
          {t('disabled', { id: target })}
        </Text>
      )}
      <SnippetDetailHeader data={data} locale={locale} timeZone={timeZone} />
      <LineReview
        key={data.id}
        pasteId={data.id}
        files={data.files}
        revision={data.currentVersion}
        history={revisions}
      >
        <CodePreviewIntlProvider>
          <PasteDetailWorkbench
            paste={data}
            revisions={revisions}
            isOwner={isOwner}
            locale={locale}
          >
            <CodePreview
              files={data.files}
              pasteId={data.id}
              commentable={builtinEnabled() && isGistOrVersioned}
            />
          </PasteDetailWorkbench>
        </CodePreviewIntlProvider>
        <Suspense>
          <CommentsSlot
            pasteId={data.id}
            pasteTitle={data.title}
            files={data.files.map((f) => ({
              fileId: f.id,
              filename: f.filename,
              syntax: f.syntax
            }))}
            currentRevision={data.currentVersion}
            locale={locale}
          />
        </Suspense>
      </LineReview>
    </div>
  )
}
