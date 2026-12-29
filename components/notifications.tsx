'use client'

import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
  markNotificationUnreadAction,
  recentNotificationsAction
} from '@/actions/notifications'
import { Avatar } from '@/components/ui/avatar'
import { toaster } from '@/components/ui/toaster'
import { commentLink } from '@/libs/comments/shared'
import type { Inbox } from '@/libs/dal/notifications'
import { Link, useRouter } from '@/libs/navigation'
import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  IconButton,
  Popover,
  Portal,
  Spinner,
  Stack,
  Text
} from '@chakra-ui/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useRef, useState, useTransition } from 'react'
import {
  HiOutlineBell,
  HiOutlineCheck,
  HiOutlineEnvelope,
  HiOutlineInbox
} from 'react-icons/hi2'

const base = '/dashboard/notifications'
const filters = [
  'all',
  'unread',
  'COMMENT_ON_PASTE',
  'REPLY_TO_COMMENT',
  'MENTION_IN_COMMENT'
] as const

export function NotificationBell({ unread }: { unread: number }) {
  const t = useTranslations('dashboard.notifications')
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState<'all' | 'unread'>('all')
  const [data, setData] = useState<(Inbox & { count: number }) | null>(null)
  const [loading, start] = useTransition()
  function load(next: 'all' | 'unread') {
    setFilter(next)
    setData(null)
    start(async () => {
      try {
        const result = await recentNotificationsAction(next)
        if (!result?.data) throw new Error()
        setData(result.data)
      } catch {
        toaster.create({ title: t('failed'), type: 'error' })
      }
    })
  }
  const count = open && data ? data.count : unread
  return (
    <Popover.Root
      open={open}
      onOpenChange={({ open }) => {
        setOpen(open)
        if (open) load('all')
      }}
      positioning={{ placement: 'bottom-end', gutter: 10, overflowPadding: 12 }}
      onEscapeKeyDown={() => trigger.current?.focus()}
      lazyMount
      unmountOnExit
    >
      <Popover.Trigger asChild>
        <IconButton
          ref={trigger}
          variant="ghost"
          size="sm"
          rounded="lg"
          color="fg.muted"
          position="relative"
          aria-label={count ? t('bell', { count }) : t('heading')}
        >
          <HiOutlineBell />
          {count > 0 && (
            <Badge
              position="absolute"
              top="-1"
              insetInlineEnd="-1"
              rounded="full"
              size="xs"
              colorPalette="teal"
              variant="solid"
            >
              {count > 99 ? '99+' : count}
            </Badge>
          )}
        </IconButton>
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content
            width="min(390px, calc(100vw - 24px))"
            maxH="min(75dvh, 640px)"
            rounded="xl"
            overflowY="auto"
            colorPalette="teal"
          >
            <Stack p="3" gap="3">
              <Popover.Title asChild>
                <Heading size="md">{t('heading')}</Heading>
              </Popover.Title>
              <Flex gap="1">
                {(['all', 'unread'] as const).map((key) => (
                  <Button
                    key={key}
                    size="xs"
                    aria-pressed={filter === key}
                    variant={filter === key ? 'subtle' : 'ghost'}
                    disabled={loading}
                    onClick={() => load(key)}
                  >
                    {t(key)}
                    {key === 'unread' ? ' (' + count + ')' : ''}
                  </Button>
                ))}
              </Flex>
              {data ? (
                <InboxList
                  inbox={data}
                  filter={filter}
                  reload={() => load(filter)}
                  close={() => setOpen(false)}
                />
              ) : loading ? (
                <Spinner />
              ) : (
                <Text>{t('failed')}</Text>
              )}
              <Button asChild size="sm" variant="surface">
                <Link href={base} onClick={() => setOpen(false)}>
                  {t('view_all')}
                </Link>
              </Button>
            </Stack>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  )
}

export function InboxList({
  inbox,
  filter,
  page = 1,
  reload,
  close
}: {
  inbox: Inbox
  filter: string
  page?: number
  reload?: () => void
  close?: () => void
}) {
  const t = useTranslations('dashboard.notifications')
  const fmt = useFormatter()
  const router = useRouter()
  const [pending, start] = useTransition()
  function mark(item?: Inbox['items'][number], href?: string) {
    start(async () => {
      try {
        const result = item
          ? await (
              item.read
                ? markNotificationUnreadAction
                : markNotificationReadAction
            )({ id: item.id })
          : await markAllNotificationsReadAction()
        if (!result?.data) throw new Error()
        if (!href) {
          reload?.()
          toaster.create({
            title: t(item?.read ? 'marked_unread' : 'marked_read'),
            type: 'success'
          })
        }
        router.refresh()
      } catch {
        toaster.create({ title: t('failed'), type: 'error' })
      }
      if (href) {
        close?.()
        router.push(href)
      }
    })
  }
  return (
    <Stack gap="3" minW="0" colorPalette="teal">
      <Flex gap="1" wrap="wrap" align="center">
        {!reload &&
          filters.map((key) => (
            <Button
              key={key}
              size="sm"
              variant={key === filter ? 'subtle' : 'ghost'}
              asChild
            >
              <Link
                href={base + '?filter=' + key}
                aria-current={key === filter ? 'page' : undefined}
              >
                {t(key)}
              </Link>
            </Button>
          ))}
        <Button
          ms="auto"
          variant="outline"
          size="xs"
          disabled={pending}
          onClick={() => mark()}
        >
          <HiOutlineCheck />
          {t('mark_all')}
        </Button>
      </Flex>
      {!inbox.items.length && (
        <Stack py="8" align="center" color="fg.muted">
          <HiOutlineInbox size={32} />
          <Text fontSize="sm">{t('empty')}</Text>
        </Stack>
      )}
      {inbox.items.map((item) => {
        const href = commentLink(item.pasteId, item.commentId)
        return (
          <Flex
            key={item.id}
            gap="2"
            align="start"
            borderWidth="1px"
            rounded="lg"
            bg={item.read ? 'bg.panel' : 'teal.subtle'}
            p={reload ? '2' : '3'}
          >
            <Box asChild flex="1" minW="0" overflowWrap="anywhere" rounded="md">
              <Link
                href={href}
                prefetch={false}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                  if (!item.read) {
                    e.preventDefault()
                    if (!pending) mark(item, href)
                  } else close?.()
                }}
              >
                <Flex gap="2" align="center" wrap="wrap">
                  <Avatar
                    size="2xs"
                    name={item.name}
                    src={item.avatar ?? undefined}
                  />
                  <Text fontWeight="semibold" fontSize="sm">
                    {item.name}
                  </Text>
                  <Text fontSize="xs" color="fg.muted">
                    {t('event.' + item.type)}
                  </Text>
                </Flex>
                <Text mt="1" fontSize="sm" fontWeight="medium" lineClamp={2}>
                  {item.title || item.pasteId}
                  {item.targetFilename ? ' / ' + item.targetFilename : ''}
                </Text>
                <Text my="1" fontSize="sm" lineClamp={2} color="fg.muted">
                  {item.excerpt}
                </Text>
                <Text fontSize="xs" color="fg.muted">
                  {fmt.dateTime(new Date(item.createdAt), {
                    dateStyle: 'medium',
                    timeStyle: 'short'
                  })}
                </Text>
              </Link>
            </Box>
            <IconButton
              aria-label={t(item.read ? 'mark_unread' : 'mark_read')}
              title={t(item.read ? 'mark_unread' : 'mark_read')}
              variant="ghost"
              size="xs"
              disabled={pending}
              onClick={() => mark(item)}
            >
              {item.read ? <HiOutlineEnvelope /> : <HiOutlineCheck />}
            </IconButton>
          </Flex>
        )
      })}
      {!reload && (
        <Flex gap="2">
          {page > 1 && (
            <Button asChild variant="outline" size="sm">
              <Link href={base + '?filter=' + filter + '&page=' + (page - 1)}>
                {t('previous')}
              </Link>
            </Button>
          )}
          {inbox.more && (
            <Button asChild variant="outline" size="sm">
              <Link href={base + '?filter=' + filter + '&page=' + (page + 1)}>
                {t('next')}
              </Link>
            </Button>
          )}
        </Flex>
      )}
    </Stack>
  )
}
