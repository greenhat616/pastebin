'use client'

import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
  markNotificationUnreadAction,
  recentNotificationsAction
} from '@/actions/notifications'
import { Avatar } from '@/components/ui/avatar'
import { toaster } from '@/components/ui/toaster'
import { lineLabel } from '@/libs/comments/lines'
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
          colorPalette="gray"
          size="sm"
          rounded="lg"
          color="fg.muted"
          _hover={{ bg: 'bg.subtle', color: 'fg' }}
          _expanded={{ bg: 'teal.subtle', color: 'teal.fg' }}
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
              borderWidth="2px"
              borderColor="bg"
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
            maxH="min(80dvh, 640px)"
            rounded="xl"
            bg="bg.panel"
            borderWidth="1px"
            borderColor="border"
            shadow="lg"
            display="flex"
            flexDirection="column"
            overflow="hidden"
          >
            <Flex
              align="center"
              justify="space-between"
              gap="2"
              px="3"
              py="2.5"
              borderBottomWidth="1px"
              borderColor="border"
              bg="bg.subtle/40"
              flexShrink={0}
            >
              <Popover.Title asChild>
                <Heading size="sm">{t('heading')}</Heading>
              </Popover.Title>
              <Flex
                gap="0.5"
                p="0.5"
                rounded="lg"
                bg="bg.subtle"
                borderWidth="1px"
                borderColor="border"
              >
                {(['all', 'unread'] as const).map((key) => (
                  <Button
                    key={key}
                    size="xs"
                    rounded="md"
                    aria-pressed={filter === key}
                    colorPalette={filter === key ? 'teal' : 'gray'}
                    variant={filter === key ? 'subtle' : 'ghost'}
                    color={filter === key ? 'teal.fg' : 'fg.muted'}
                    disabled={loading}
                    onClick={() => load(key)}
                  >
                    {t(key)}
                    {key === 'unread' ? ' (' + count + ')' : ''}
                  </Button>
                ))}
              </Flex>
            </Flex>
            <Box flex="1" minH="0" overflowY="auto" p="3">
              {data ? (
                <InboxList
                  inbox={data}
                  filter={filter}
                  reload={() => load(filter)}
                  close={() => setOpen(false)}
                />
              ) : loading ? (
                <Flex py="6" justify="center">
                  <Spinner size="sm" color="teal.solid" />
                </Flex>
              ) : (
                <Text fontSize="sm" color="fg.muted">
                  {t('failed')}
                </Text>
              )}
            </Box>
            <Box
              px="3"
              py="2.5"
              borderTopWidth="1px"
              borderColor="border"
              bg="bg.subtle/40"
              flexShrink={0}
            >
              <Button
                asChild
                w="full"
                size="sm"
                colorPalette="teal"
                variant="subtle"
              >
                <Link href={base} onClick={() => setOpen(false)}>
                  {t('view_all')}
                </Link>
              </Button>
            </Box>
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
    <Stack gap={reload ? '2' : '3'} minW="0">
      <Flex gap="1" wrap="wrap" align="center">
        {!reload &&
          filters.map((key) => (
            <Button
              key={key}
              size="sm"
              colorPalette={key === filter ? 'teal' : 'gray'}
              variant={key === filter ? 'subtle' : 'ghost'}
              color={key === filter ? 'teal.fg' : 'fg.muted'}
              _hover={
                key === filter ? undefined : { color: 'fg', bg: 'bg.subtle' }
              }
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
          colorPalette="gray"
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
        const { lineStart, lineEnd, targetRevision } = item.comment
        const href = commentLink(item.pasteId, item.commentId)
        return (
          <Flex
            key={item.id}
            gap="2"
            align="start"
            borderWidth="1px"
            borderColor={
              item.read
                ? 'border'
                : { _light: 'teal.200', _dark: 'teal.800/80' }
            }
            rounded="xl"
            bg={
              item.read
                ? 'bg.panel'
                : { _light: 'teal.50/55', _dark: 'teal.950/35' }
            }
            _hover={{
              borderColor: item.read ? 'border.emphasized' : 'teal.solid'
            }}
            transition="border-color 120ms ease"
            p={reload ? '2.5' : '3.5'}
          >
            <Box
              asChild
              flex="1"
              minW="0"
              overflowWrap="anywhere"
              rounded="md"
              focusVisibleRing="outside"
            >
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
                  {!item.read && (
                    <Box
                      boxSize="2"
                      rounded="full"
                      bg="teal.solid"
                      flexShrink={0}
                      aria-hidden="true"
                    />
                  )}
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
                  {lineStart && lineEnd && targetRevision
                    ? ' · v' +
                      targetRevision +
                      ' ' +
                      lineLabel({ lineStart, lineEnd })
                    : ''}
                </Text>
                <Text my="1" fontSize="xs" lineClamp={2} color="fg.muted">
                  {item.excerpt}
                </Text>
                <Text fontSize="xs" color="fg.subtle">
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
              colorPalette="gray"
              color="fg.muted"
              _hover={{ color: 'teal.fg', bg: 'teal.subtle' }}
              size="xs"
              flexShrink={0}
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
            <Button asChild colorPalette="gray" variant="outline" size="sm">
              <Link href={base + '?filter=' + filter + '&page=' + (page - 1)}>
                {t('previous')}
              </Link>
            </Button>
          )}
          {inbox.more && (
            <Button asChild colorPalette="gray" variant="outline" size="sm">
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
