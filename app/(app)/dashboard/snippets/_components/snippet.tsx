'use client'
import { useRevisionCommand } from '@/components/captcha/content'

import { deletePasteAction, upgradePasteToGistAction } from '@/actions/paste'
import { Button } from '@/components/ui/button'
import { Tag } from '@/components/ui/tag'
import { toaster } from '@/components/ui/toaster'
import { PasteType } from '@/enums/paste'
import type { UserVisibleSnippetDTO } from '@/libs/dal/paste'
import { getStaggerDelay, MOTION_ENTER, MOTION_SPRING } from '@/libs/motion'
import { Link, useRouter } from '@/libs/navigation'
import { getDisplayNameByLanguageID } from '@/libs/shiki/languages'
import { formatRelativeTime } from '@/utils/formatter'
import { Box, Card, Flex, Text } from '@chakra-ui/react'
import { m } from 'motion/react'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import { HiOutlineSparkles, HiOutlineTrash } from 'react-icons/hi2'

export type SnippetItem = Pick<
  UserVisibleSnippetDTO,
  'id' | 'title' | 'description' | 'syntax' | 'type' | 'createdAt' | 'expiredAt'
> & {
  fileCount?: number
  filenames?: string[]
  excerpt?: string | null
  currentVersion?: number
}

export type SnippetProps = {
  locale: string
  timeZone: string
  snippet: SnippetItem
  index?: number
  onUpgraded?: (id: string) => void
  onDeleted?: (id: string) => void
}

export default function Snippet({
  locale,
  snippet,
  index = 0,
  onUpgraded,
  onDeleted
}: SnippetProps) {
  const t = useTranslations('dashboard.snippets')
  const router = useRouter()
  const upgrade = useRevisionCommand()

  const isGist = (snippet.type as PasteType) === PasteType.Gist
  const fileCount = snippet.fileCount ?? 1
  const names = snippet.filenames ?? []
  const currentVersion = snippet.currentVersion ?? 1
  const shortId = snippet.id.slice(0, 8)
  const hasTitle = Boolean(snippet.title?.trim())

  const { executeAsync: executeUpgrade, isPending: isUpgrading } = useAction(
    upgradePasteToGistAction,
    {
      onSuccess() {
        toaster.create({
          title: t('toast.upgraded_title'),
          description: t('toast.upgraded_desc'),
          type: 'success'
        })
        onUpgraded?.(snippet.id)
        router.refresh()
      },
      onError({ error }) {
        toaster.create({
          title: t('toast.failed_title'),
          description: error.serverError?.message ?? 'Unknown error',
          type: 'error'
        })
      }
    }
  )

  const { executeAsync: executeDelete, isPending: isDeleting } = useAction(
    deletePasteAction,
    {
      onSuccess() {
        toaster.create({
          title: t('toast.deleted_title'),
          type: 'info'
        })
        onDeleted?.(snippet.id)
        router.refresh()
      },
      onError({ error }) {
        toaster.create({
          title: t('toast.failed_title'),
          description: error.serverError?.message ?? 'Unknown error',
          type: 'error'
        })
      }
    }
  )

  return (
    <m.div
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        ...MOTION_ENTER,
        delay: getStaggerDelay(index),
        layout: MOTION_SPRING
      }}
    >
      {upgrade.dialog}
      <Card.Root
        variant="outline"
        rounded="2xl"
        bg="bg.panel"
        borderColor="border"
        className="flex h-full flex-col"
        transition="border-color 140ms cubic-bezier(0.2, 0, 0, 1), background-color 140ms cubic-bezier(0.2, 0, 0, 1)"
        _hover={{ borderColor: 'teal.solid', bg: 'bg.subtle' }}
      >
        <Link href={`/v/${snippet.id}`} className="block flex-1">
          <Card.Header pb="2">
            <Flex align="flex-start" justify="space-between" gap="3">
              <Box minW="0" flex="1">
                <h2
                  className={
                    hasTitle
                      ? 'truncate text-base font-semibold text-foreground'
                      : 'truncate font-mono text-sm font-medium text-muted-foreground'
                  }
                >
                  {hasTitle ? snippet.title : t('untitled', { id: shortId })}
                </h2>
              </Box>

              <Flex align="center" gap="1.5" flexShrink={0}>
                {isGist ? (
                  <>
                    <Tag colorPalette="teal" size="sm">
                      {t('gist_badge')}
                    </Tag>
                    <Tag colorPalette="teal" size="sm" fontFamily="mono">
                      v{currentVersion}
                    </Tag>
                  </>
                ) : (
                  <Tag size="sm">{t('quick_badge')}</Tag>
                )}
                <Tag size="sm" fontFamily="mono">
                  {fileCount > 1
                    ? t('file_count', { count: fileCount })
                    : getDisplayNameByLanguageID(snippet.syntax || 'text')}
                </Tag>
              </Flex>
            </Flex>
          </Card.Header>

          <Card.Body pt="0" pb="3">
            {snippet.description ? (
              <Text fontSize="sm" color="fg.muted" lineClamp={1} mb="2.5">
                {snippet.description}
              </Text>
            ) : !snippet.excerpt ? (
              <Text fontSize="sm" color="fg.subtle" fontStyle="italic" mb="2.5">
                {t('no_description')}
              </Text>
            ) : null}

            {fileCount > 1 ? (
              <Flex gap="1.5" align="center" h="9" overflow="hidden">
                {names.map((name) => (
                  <Text
                    key={name}
                    title={name}
                    fontFamily="mono"
                    truncate
                    px="2"
                    py="1"
                    fontSize="xs"
                    bg="bg.subtle"
                    borderWidth="1px"
                    rounded="full"
                  >
                    {name}
                  </Text>
                ))}
                {fileCount > names.length && (
                  <Text fontSize="xs" color="fg.muted" flexShrink="0">
                    +{fileCount - names.length}
                  </Text>
                )}
              </Flex>
            ) : (
              snippet.excerpt && (
                <Box
                  px="3"
                  py="2"
                  rounded="lg"
                  bg="bg.canvas"
                  borderWidth="1px"
                  borderColor="border"
                  fontFamily="mono"
                  fontSize="xs"
                  color="fg.muted"
                  truncate
                  data-testid={`snippet-excerpt-${snippet.id}`}
                >
                  {snippet.excerpt}
                </Box>
              )
            )}
          </Card.Body>
        </Link>

        <Flex
          align="center"
          justify="space-between"
          wrap="wrap"
          gap="2"
          px="6"
          py="3"
          borderTopWidth="1px"
          borderColor="border"
        >
          <Flex align="center" gap="2" fontSize="xs" color="fg.subtle" minW="0">
            <span className="truncate">
              {t('posted_on', {
                time: formatRelativeTime(snippet.createdAt, { locale })
              })}
            </span>
            <span>·</span>
            <span className="truncate">
              {snippet.expiredAt
                ? t('expires', {
                    time: formatRelativeTime(snippet.expiredAt, { locale })
                  })
                : t('never_expires')}
            </span>
          </Flex>

          <Flex align="center" gap="1.5" flexShrink={0}>
            {!isGist && (
              <Button
                type="button"
                size="xs"
                variant="outline"
                colorPalette="teal"
                rounded="md"
                loading={isUpgrading || upgrade.busy}
                loadingText={t('actions.upgrading')}
                data-testid={`upgrade-snippet-${snippet.id}`}
                onClick={() =>
                  void upgrade.run(
                    { kind: 'upgrade', pasteId: snippet.id },
                    (captcha) =>
                      executeUpgrade({ pasteId: snippet.id, captcha })
                  )
                }
              >
                <HiOutlineSparkles className="h-3.5 w-3.5" aria-hidden />
                {t('actions.upgrade')}
              </Button>
            )}
            <Button
              type="button"
              size="xs"
              variant="ghost"
              colorPalette="red"
              rounded="md"
              loading={isDeleting}
              aria-label={t('actions.delete')}
              data-testid={`delete-snippet-${snippet.id}`}
              onClick={() => void executeDelete({ id: snippet.id })}
            >
              <HiOutlineTrash className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </Flex>
        </Flex>
      </Card.Root>
    </m.div>
  )
}
