'use client'

import { deleteCommentAction } from '@/actions/comments'
import { Avatar } from '@/components/ui/avatar'
import { toaster } from '@/components/ui/toaster'
import { commentLink, findAnchorFile } from '@/libs/comments/shared'
import type { CommentableFileSummary, CommentItem } from '@/libs/comments/types'
import { MOTION_EASE } from '@/libs/motion'
import { Link, useRouter } from '@/libs/navigation'
import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  IconButton,
  NativeSelect,
  Stack,
  Text
} from '@chakra-ui/react'
import { m, useReducedMotion } from 'motion/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { useEffect, useEffectEvent, useState, useTransition } from 'react'
import { HiOutlineChatBubbleLeftRight, HiOutlineLink } from 'react-icons/hi2'
import BuiltinComposerLazy from './BuiltinComposerLazy'
import { lineLabel } from '@/libs/comments/lines'
import { useLineReview } from './LineReview'
import { Snapshot } from './InlineThread'
import styles from './markdown.module.css'

interface Props {
  pasteId: string
  items: CommentItem[]
  files: CommentableFileSummary[]
  revision: number
  signedIn: boolean
}
type Context = { kind: 'edit' | 'reply' | 'quote'; item: CommentItem }

export default function Discussion({
  pasteId,
  items,
  files,
  revision,
  signedIn
}: Props) {
  const t = useTranslations('comments')
  const review = useLineReview()
  const publish = review?.publish
  const jump = review?.jump
  const [scope, setScope] = useState('all')
  useEffect(() => {
    publish?.({ items, signedIn })
    return () => publish?.(undefined)
  }, [items, signedIn, publish])
  const fmt = useFormatter()
  const router = useRouter()
  const [filter, setFilter] = useState('')
  const [file, setFile] = useState('')
  const [context, setContext] = useState<Context>()
  const [confirm, setConfirm] = useState<string>()
  const [pending, start] = useTransition()
  const [sequence, setSequence] = useState(0)
  const target = useSearchParams().get('comment')
  const reduced = useReducedMotion()
  const [highlight, setHighlight] = useState<string>()
  function reset() {
    setContext(undefined)
    setFile('')
    setSequence((n) => n + 1)
  }
  useEffect(() => {
    const section = document.getElementById('discussion')
    function select(event: Event) {
      setFile((event as CustomEvent<string>).detail)
      setContext(undefined)
      setSequence((n) => n + 1)
      document.getElementById('composer')?.scrollIntoView({ block: 'center' })
    }
    section?.addEventListener('comment-file', select)
    return () => section?.removeEventListener('comment-file', select)
  }, [])
  // Revalidation must not reopen a thread the user just resolved.
  const jumpToLine = useEffectEvent((id: string) => {
    const item = items.find((c) => c.id === id)
    if (!item?.lineStart || !findAnchorFile(item, files, revision) || !jump)
      return false
    jump(item)
    return true
  })
  useEffect(() => {
    if (!target || jumpToLine(target)) return
    const frame = requestAnimationFrame(() => {
      setFilter('')
      setScope('all')
      setHighlight(target)
      requestAnimationFrame(() => {
        const el = document.getElementById('comment-' + target)
        el?.scrollIntoView({ block: 'center' })
        el?.focus({ preventScroll: true })
      })
    })
    const timer = setTimeout(() => setHighlight(undefined), 1200)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [target])
  function compose(kind: Context['kind'], item: CommentItem) {
    setContext({ kind, item })
    setFile('')
    // A reply target changes the challenge but keeps the draft and mentions.
    if (kind !== 'reply' || context?.kind === 'edit') setSequence((n) => n + 1)
    document.getElementById('composer')?.scrollIntoView({ block: 'center' })
  }
  function remove(item: CommentItem) {
    start(async () => {
      try {
        const result = await deleteCommentAction({
          pasteId,
          commentId: item.id,
          expectedVersion: item.version
        })
        if (!result?.data) {
          toaster.create({
            title: result?.serverError?.message ?? t('failed'),
            type: 'error'
          })
          return
        }
        if (context?.item.id === item.id) reset()
        setConfirm(undefined)
        toaster.create({ title: t('removed'), type: 'success' })
        router.refresh()
      } catch {
        toaster.create({ title: t('failed'), type: 'error' })
      }
    })
  }
  function anchor(c: CommentItem) {
    if (!c.targetFilename) return null
    const current = findAnchorFile(c, files, revision)
    const thread = review?.threads.get(c.parentId ?? c.id)
    if (thread) {
      const label = thread.current
        ? lineLabel(thread.current)
        : t('outdated') +
          ' · v' +
          thread.revision +
          ' ' +
          lineLabel(thread.original)
      const text = (thread.file?.filename ?? thread.filename) + ' · ' + label
      return (
        <>
          {thread.file ? (
            <Button
              variant="subtle"
              colorPalette="teal"
              size="xs"
              maxW="100%"
              h="auto"
              py="1"
              whiteSpace="normal"
              overflowWrap="anywhere"
              fontFamily="mono"
              onClick={() => jump?.(c)}
            >
              {text}
            </Button>
          ) : (
            <Badge whiteSpace="normal">{text}</Badge>
          )}
          {thread.root?.resolved && (
            <Badge colorPalette="teal">{t('resolved')}</Badge>
          )}
          {(!c.parentId || !thread.root) && (
            <Box w="100%" minW="0">
              <Snapshot thread={thread} compact={!!thread.current} />
            </Box>
          )}
        </>
      )
    }
    const snapshot = { name: c.targetFilename, revision: c.targetRevision ?? 1 }
    return (
      <Badge
        variant="subtle"
        colorPalette="teal"
        fontFamily="mono"
        size="sm"
        maxW="100%"
        whiteSpace="normal"
        wordBreak="break-word"
      >
        {current
          ? current.filename +
            (current.filename !== c.targetFilename
              ? ' ' + t('renamed', snapshot)
              : '')
          : t('historical', snapshot)}
      </Badge>
    )
  }
  function card(c: CommentItem) {
    const active = highlight === c.id
    return (
      <m.article
        key={c.id}
        id={'comment-' + c.id}
        tabIndex={-1}
        className="focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500"
        style={{ scrollMarginTop: 84, borderRadius: 12 }}
        animate={{
          boxShadow:
            active && !reduced
              ? [
                  '0 0 0 0px transparent',
                  '0 0 0 3px var(--chakra-colors-teal-500)',
                  '0 0 0 0px transparent'
                ]
              : '0 0 0 0px transparent'
        }}
        transition={{ duration: reduced ? 0 : 1.2, ease: MOTION_EASE }}
      >
        <Stack
          gap="3"
          p={{ base: '3.5', md: '4' }}
          rounded="xl"
          borderWidth="1px"
          borderColor={active ? 'teal.solid' : 'border'}
          bg={active ? 'teal.subtle' : 'bg.panel'}
          minW="0"
          overflowWrap="anywhere"
        >
          <Flex gap="2" align="start" justify="space-between">
            <Flex gap="2" align="center" wrap="wrap" minW="0" flex="1">
              <Avatar size="xs" name={c.name} src={c.avatarUrl ?? undefined} />
              <Text fontWeight="semibold" fontSize="sm">
                {c.name}
              </Text>
              {c.author && (
                <Badge size="sm" variant="subtle" colorPalette="teal">
                  {t('author')}
                </Badge>
              )}
              <Text fontSize="xs" color="fg.muted">
                {fmt.dateTime(new Date(c.createdAt), {
                  dateStyle: 'medium',
                  timeStyle: 'short'
                })}
                {c.edited ? ' · ' + t('edited') : ''}
              </Text>
            </Flex>
            <IconButton
              flexShrink={0}
              size="xs"
              variant="ghost"
              colorPalette="gray"
              color="fg.muted"
              _hover={{ color: 'fg', bg: 'bg.subtle' }}
              aria-label={t('copy')}
              title={t('copy')}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    location.origin + commentLink(pasteId, c.id)
                  )
                  toaster.create({ title: t('copied'), type: 'success' })
                } catch {
                  toaster.create({ title: t('failed'), type: 'error' })
                }
              }}
            >
              <HiOutlineLink />
            </IconButton>
          </Flex>
          {(c.replyName || c.targetFilename) && (
            <Flex gap="2" wrap="wrap" align="center">
              {c.replyName && (
                <Text fontSize="xs" color="fg.muted">
                  ↳ {t('reply_to', { name: c.replyName })}
                </Text>
              )}
              {anchor(c)}
            </Flex>
          )}
          <Box
            className={styles.body}
            dangerouslySetInnerHTML={{ __html: c.html }}
          />
          {signedIn && (
            <Flex gap="1" wrap="wrap" pt="0.5">
              <Button
                size="xs"
                variant="ghost"
                colorPalette="gray"
                color="fg.muted"
                _hover={{ color: 'fg', bg: 'bg.subtle' }}
                onClick={() => compose('reply', c)}
              >
                {t('reply')}
              </Button>
              <Button
                size="xs"
                variant="ghost"
                colorPalette="gray"
                color="fg.muted"
                _hover={{ color: 'fg', bg: 'bg.subtle' }}
                onClick={() => compose('quote', c)}
              >
                {t('quote')}
              </Button>
              {c.mine && (
                <>
                  <Button
                    size="xs"
                    variant="ghost"
                    colorPalette="gray"
                    color="fg.muted"
                    _hover={{ color: 'fg', bg: 'bg.subtle' }}
                    onClick={() => compose('edit', c)}
                  >
                    {t('edit')}
                  </Button>
                  {confirm === c.id ? (
                    <>
                      <Button
                        size="xs"
                        colorPalette="red"
                        loading={pending}
                        onClick={() => remove(c)}
                      >
                        {t('confirm')}
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        colorPalette="gray"
                        color="fg.muted"
                        _hover={{ color: 'fg', bg: 'bg.subtle' }}
                        onClick={() => setConfirm(undefined)}
                      >
                        {t('cancel')}
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="xs"
                      variant="ghost"
                      colorPalette="red"
                      onClick={() => setConfirm(c.id)}
                    >
                      {t('delete')}
                    </Button>
                  )}
                </>
              )}
            </Flex>
          )}
        </Stack>
      </m.article>
    )
  }
  const threads = new Map<
    string,
    { root?: CommentItem; replies: CommentItem[] }
  >()
  for (const item of items) {
    if (filter && findAnchorFile(item, files, revision)?.filename !== filter)
      continue
    const key = item.parentId ?? item.id
    const lineThread = review?.threads.get(key)
    if (
      scope !== 'all' &&
      (!lineThread || (scope === 'open' && lineThread.root?.resolved))
    )
      continue
    const thread = threads.get(key) ?? { replies: [] }
    if (item.parentId) thread.replies.push(item)
    else thread.root = item
    threads.set(key, thread)
  }
  function selector(
    value: string,
    onChange: (s: string) => void,
    label: string,
    all: string
  ) {
    return (
      <NativeSelect.Root width="min(100%, 16rem)" minW="0" size="sm">
        <NativeSelect.Field
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          textOverflow="ellipsis"
        >
          <option value="">{all}</option>
          {files.map((f) => (
            <option key={f.filename} value={f.filename}>
              {f.filename}
            </option>
          ))}
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
    )
  }
  const current = context?.item
  return (
    <Stack
      as="section"
      id="discussion"
      scrollMarginTop="20"
      gap="4"
      mt="8"
      minW="0"
    >
      <Flex
        align="center"
        justify="space-between"
        wrap="wrap"
        gap="3"
        pb="3"
        borderBottomWidth="1px"
        borderColor="border"
      >
        <Flex gap="2" align="center">
          <Box color="teal.fg" display="inline-flex">
            <HiOutlineChatBubbleLeftRight />
          </Box>
          <Heading size="md">{t('heading')}</Heading>
          <Badge colorPalette="teal" variant="subtle" rounded="full">
            {items.length}
          </Badge>
        </Flex>
        {!!review?.threads.size && (
          <Flex gap="1" wrap="wrap">
            {(['all', 'inline', 'open'] as const).map((key) => (
              <Button
                key={key}
                size="xs"
                colorPalette="teal"
                variant={scope === key ? 'subtle' : 'ghost'}
                aria-pressed={scope === key}
                onClick={() => setScope(key)}
              >
                {t(key)}
              </Button>
            ))}
          </Flex>
        )}
        {!!files.length && selector(filter, setFilter, t('filter'), t('all'))}
      </Flex>
      {!threads.size && (
        <Text
          p="5"
          rounded="xl"
          borderWidth="1px"
          borderColor="border"
          bg="bg.panel"
          color="fg.muted"
          fontSize="sm"
        >
          {t('empty')}
        </Text>
      )}
      {[...threads].map(([key, { root, replies }]) => (
        <Stack key={key} minW="0" gap="3">
          {root ? (
            card(root)
          ) : (
            <Box
              px={{ base: '3.5', md: '4' }}
              py="3"
              rounded="xl"
              borderWidth="1px"
              borderStyle="dashed"
              borderColor="border"
              bg="bg.subtle/50"
            >
              <Text fontSize="sm" fontStyle="italic" color="fg.muted">
                {t('deleted')}
              </Text>
            </Box>
          )}
          {!!replies.length && (
            <Stack
              gap="3"
              minW="0"
              borderInlineStartWidth="2px"
              borderColor="border.emphasized"
              ms={{ base: '2', md: '5' }}
              ps={{ base: '3', md: '4' }}
            >
              {replies.map(card)}
            </Stack>
          )}
        </Stack>
      ))}
      <Stack
        id="composer"
        scrollMarginTop="20"
        borderWidth="1px"
        borderColor="border"
        bg="bg.panel"
        rounded="xl"
        p={{ base: '3.5', md: '4' }}
        gap="3"
        minW="0"
      >
        {!signedIn ? (
          <Button asChild colorPalette="teal" variant="surface">
            <Link
              href={
                '/auth/signin?callbackUrl=' +
                encodeURIComponent('/v/' + pasteId + '#discussion')
              }
            >
              {t('signin')}
            </Link>
          </Button>
        ) : (
          <>
            <Flex
              gap="2"
              align="center"
              wrap="wrap"
              justify="space-between"
              overflowWrap="anywhere"
            >
              <Heading size="sm">
                {context
                  ? context.kind === 'edit'
                    ? t('edit')
                    : t('reply_to', { name: context.item.name })
                  : t('write')}
              </Heading>
              {current ? (
                <Flex gap="2" align="center" wrap="wrap">
                  {anchor(current)}
                  <Button
                    size="xs"
                    variant="ghost"
                    colorPalette="gray"
                    color="fg.muted"
                    _hover={{ color: 'fg', bg: 'bg.subtle' }}
                    onClick={reset}
                  >
                    {t('cancel')}
                  </Button>
                </Flex>
              ) : (
                !!files.length &&
                selector(file, setFile, t('target'), t('global'))
              )}
            </Flex>
            <BuiltinComposerLazy
              key={sequence}
              pasteId={pasteId}
              revision={revision}
              file={files.find((f) => f.filename === file)}
              edit={context?.kind === 'edit' ? current : undefined}
              replyId={context?.kind !== 'edit' ? current?.id : undefined}
              initial={
                context?.kind === 'edit'
                  ? context.item.content
                  : context?.kind === 'quote'
                    ? '> @' +
                      context.item.name +
                      ':\n' +
                      context.item.content
                        .split('\n')
                        .map((line) => '> ' + line)
                        .join('\n') +
                      '\n\n'
                    : ''
              }
              onDone={() => {
                reset()
                setFilter('')
                router.refresh()
              }}
            />
          </>
        )}
      </Stack>
    </Stack>
  )
}
