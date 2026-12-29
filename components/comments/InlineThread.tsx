'use client'

import { resolveCommentThreadAction } from '@/actions/comments'
import { Avatar } from '@/components/ui/avatar'
import { toaster } from '@/components/ui/toaster'
import { lineLabel, type LineThread } from '@/libs/comments/lines'
import type { CommentItem } from '@/libs/comments/types'
import { useRouter } from '@/libs/navigation'
import { Badge, Box, Button, Flex, Stack, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useEffect, useState, useTransition } from 'react'
import {
  HiChevronRight,
  HiChevronDown,
  HiOutlineCheckCircle,
  HiOutlineChatBubbleLeftRight
} from 'react-icons/hi2'
import BuiltinComposerLazy from './BuiltinComposerLazy'
import type { Review } from './LineReview'
import styles from './markdown.module.css'

export function Snapshot({
  thread,
  compact = false
}: {
  thread: LineThread
  compact?: boolean
}) {
  const html = thread.root?.snippetHtml
  return (
    <Box
      bg="bg.subtle"
      rounded="md"
      px="3"
      py="2"
      fontFamily="mono"
      fontSize="xs"
      lineHeight="1.62"
      overflowX="auto"
      minW="0"
      maxW="100%"
      css={
        compact
          ? { '& pre': { maxHeight: '6.48em', overflowY: 'hidden' } }
          : undefined
      }
    >
      {html ? (
        <Box dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <Box as="pre">{thread.snippet}</Box>
      )}
    </Box>
  )
}

export default function InlineThread({
  thread,
  review,
  active
}: {
  thread: LineThread
  review: Review
  active?: Review['target']
}) {
  const { root, replies, current, original } = thread
  const { pasteId, revision, signedIn } = review
  const t = useTranslations('comments')
  const router = useRouter()
  const [open, setOpen] = useState(!!current && !root?.resolved)
  const [reply, setReply] = useState<CommentItem>()
  const [pending, start] = useTransition()
  useEffect(() => {
    if (!active) return
    const frame = requestAnimationFrame(() => setOpen(true))
    return () => cancelAnimationFrame(frame)
  }, [active])
  useEffect(() => {
    if (!active || !open) return
    const frame = requestAnimationFrame(() => {
      const el = document.getElementById('inline-comment-' + active.commentId)
      el?.scrollIntoView({ block: 'center' })
      el?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [active, open])

  function resolve(item: CommentItem) {
    start(async () => {
      try {
        const result = await resolveCommentThreadAction({
          pasteId,
          commentId: item.id,
          expectedVersion: item.version,
          resolved: !item.resolved
        })
        if (result?.data) {
          setOpen(item.resolved)
          router.refresh()
        } else
          toaster.create({
            title: result?.serverError?.message ?? t('failed'),
            type: 'error'
          })
      } catch {
        toaster.create({ title: t('failed'), type: 'error' })
      }
    })
  }
  function card(item: CommentItem) {
    return (
      <Stack
        key={item.id}
        id={'inline-comment-' + item.id}
        tabIndex={-1}
        gap="1"
        minW="0"
        p="2"
        rounded="md"
        bg={active?.commentId === item.id ? 'teal.subtle' : undefined}
        _focus={{ outline: 'none' }}
        overflowWrap="anywhere"
      >
        <Flex align="center" gap="2" wrap="wrap">
          <Avatar
            size="2xs"
            name={item.name}
            src={item.avatarUrl ?? undefined}
          />
          <Text fontWeight="semibold" fontSize="sm">
            {item.name}
          </Text>
          {item.author && (
            <Badge colorPalette="teal" size="sm">
              {t('author')}
            </Badge>
          )}
          {item.replyName && (
            <Text color="fg.muted" fontSize="xs">
              ↳ {item.replyName}
            </Text>
          )}
          {signedIn && (
            <Button
              ms="auto"
              size="xs"
              variant="ghost"
              colorPalette="teal"
              onClick={() => setReply(item)}
            >
              {t('reply')}
            </Button>
          )}
        </Flex>
        <Box
          className={styles.body}
          dangerouslySetInnerHTML={{ __html: item.html }}
        />
      </Stack>
    )
  }
  const source = 'v' + thread.revision + ' ' + lineLabel(original)
  return (
    <Stack
      gap="1"
      px="2"
      py="1.5"
      borderWidth="1px"
      borderColor={active ? 'teal.solid' : 'border'}
      rounded="lg"
      bg="bg.panel"
      minW="0"
    >
      <Flex gap="1" wrap="wrap" align="center">
        <Button
          size="xs"
          colorPalette="teal"
          variant="ghost"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          {open ? <HiChevronDown /> : <HiChevronRight />}
          {root?.resolved ? (
            <HiOutlineCheckCircle />
          ) : (
            <HiOutlineChatBubbleLeftRight />
          )}
          {root?.resolved && t('resolved') + ' · '}
          {current ? lineLabel(current) : t('outdated') + ' · ' + source}
          {!open && ' · ' + (replies.length + Number(!!root))}
        </Button>
        {current && thread.revision !== revision && (
          <Text fontSize="xs" color="fg.muted">
            {t('moved', { source })}
          </Text>
        )}
        {root?.canResolve && (
          <Button
            ms="auto"
            size="xs"
            colorPalette="teal"
            variant="surface"
            loading={pending}
            onClick={() => resolve(root)}
          >
            {t(root.resolved ? 'reopen' : 'resolve')}
          </Button>
        )}
      </Flex>
      <Stack hidden={!open} gap="1">
        {!current && <Snapshot thread={thread} />}
        {root ? (
          card(root)
        ) : (
          <Text fontSize="sm" color="fg.muted">
            {t('deleted')}
          </Text>
        )}
        {!!replies.length && (
          <Stack
            ms="3"
            ps="2"
            gap="1"
            borderLeftWidth="2px"
            borderColor="teal.muted"
          >
            {replies.map(card)}
          </Stack>
        )}
        {reply && (
          <>
            <Flex align="center" justify="space-between">
              <Text fontSize="xs">{t('reply_to', { name: reply.name })}</Text>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => setReply(undefined)}
              >
                {t('cancel')}
              </Button>
            </Flex>
            <BuiltinComposerLazy
              key={reply.id}
              initial=""
              pasteId={pasteId}
              revision={revision}
              replyId={reply.id}
              onDone={() => {
                setReply(undefined)
                router.refresh()
              }}
            />
          </>
        )}
      </Stack>
    </Stack>
  )
}
