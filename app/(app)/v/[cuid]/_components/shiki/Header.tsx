'use client'

import { MOTION_MICRO } from '@/libs/motion'
import { getDisplayNameByLanguageID } from '@/libs/shiki/languages'
import { Badge, Box, Button, Flex, Text, useMediaQuery } from '@chakra-ui/react'
import { m } from 'motion/react'
import { useTranslations } from 'next-intl'
import {
  HiChevronDown,
  HiOutlineChatBubbleLeftRight,
  HiOutlineCheck,
  HiOutlineClipboardDocument
} from 'react-icons/hi2'
import styles from '../CodePreview.module.css'

type Props = {
  lang: string
  filename?: string
  rawHref?: string
  lines: number
  toggle?: React.ReactNode
  collapsed?: boolean
  onToggleCollapse?: () => void
  openCommentCount?: number
  copied: boolean
  active: boolean
  onCopyClick: () => void
}

export default function ShikiHeader({
  lang,
  filename,
  rawHref,
  lines,
  active,
  toggle,
  collapsed = false,
  onToggleCollapse,
  openCommentCount = 0,
  copied,
  onCopyClick
}: Props) {
  const t = useTranslations('code-preview')
  const [hover] = useMediaQuery(['(hover: hover) and (pointer: fine)'], {
    fallback: [false]
  })
  const show = !hover || active || copied
  const langName = getDisplayNameByLanguageID(lang)
  const displayName = filename || langName

  return (
    <Flex
      align="center"
      gap="2"
      minH="40px"
      px={{ base: '2.5', sm: '3' }}
      py="1.5"
      borderBottomWidth={collapsed ? '0' : '1px'}
      bg="bg.subtle"
      color="fg.muted"
      fontSize="xs"
    >
      {onToggleCollapse && (
        <Button
          type="button"
          size="xs"
          variant="ghost"
          h="6"
          w="6"
          minW="6"
          p="0"
          color="fg.muted"
          _hover={{ color: 'fg', bg: 'bg.muted' }}
          aria-expanded={!collapsed}
          aria-label={t(
            collapsed ? 'folding.expand_file' : 'folding.collapse_file',
            { name: displayName }
          )}
          title={t(
            collapsed ? 'folding.expand_file' : 'folding.collapse_file',
            { name: displayName }
          )}
          onClick={onToggleCollapse}
        >
          <Box
            as="span"
            display="inline-flex"
            transition="transform 160ms ease"
            transform={collapsed ? 'rotate(-90deg)' : undefined}
          >
            <HiChevronDown aria-hidden="true" />
          </Box>
        </Button>
      )}

      <Flex align="center" gap="2" minW="0" me="auto">
        <Text
          fontWeight="medium"
          fontFamily="mono"
          fontSize="13px"
          color="fg"
          truncate
          title={filename}
        >
          {displayName}
        </Text>
        {filename && (
          <Badge
            size="sm"
            variant="outline"
            colorPalette="gray"
            fontWeight="medium"
            hideBelow="sm"
            flexShrink="0"
          >
            {langName}
          </Badge>
        )}
        {collapsed && show && (
          <Text
            as="span"
            fontSize="xs"
            fontFamily="mono"
            color="fg.subtle"
            flexShrink="0"
            hideBelow="sm"
          >
            {t('lines', { count: lines })}
          </Text>
        )}
        {openCommentCount > 0 && (
          <Badge
            size="sm"
            variant="subtle"
            colorPalette="teal"
            flexShrink="0"
            display="inline-flex"
            alignItems="center"
            gap="1"
            title={t('folding.unresolved_comments', {
              count: openCommentCount
            })}
          >
            <HiOutlineChatBubbleLeftRight aria-hidden="true" />
            <Box as="span" hideBelow="md">
              {t('folding.unresolved_short', { count: openCommentCount })}
            </Box>
            <Box as="span" hideFrom="md">
              {openCommentCount}
            </Box>
          </Badge>
        )}
      </Flex>

      {toggle}

      <Box
        display="grid"
        alignItems="center"
        justifyItems="center"
        flexShrink="0"
      >
        <m.span
          style={{ gridArea: '1 / 1', pointerEvents: 'none' }}
          initial={false}
          animate={{ opacity: show ? 0 : 1 }}
          transition={MOTION_MICRO}
        >
          {t('lines', { count: lines })}
        </m.span>
        <m.div
          style={{ gridArea: '1 / 1', pointerEvents: show ? 'auto' : 'none' }}
          initial={false}
          animate={{ opacity: show ? 1 : 0, y: show ? 0 : 2 }}
          transition={MOTION_MICRO}
        >
          <Button
            type="button"
            className={styles['copy-button']}
            size="xs"
            h="6"
            px="2"
            variant="outline"
            colorPalette="teal"
            bg="bg.panel"
            onClick={onCopyClick}
          >
            {copied ? <HiOutlineCheck /> : <HiOutlineClipboardDocument />}
            {t(copied ? 'actions.copied' : 'actions.copy')}
          </Button>
        </m.div>
      </Box>

      {rawHref && (
        <Button
          asChild
          variant="ghost"
          size="xs"
          fontFamily="mono"
          h="6"
          px="2"
          color="fg.muted"
        >
          <a href={rawHref} target="_blank" rel="noopener noreferrer">
            {t('actions.raw')}
          </a>
        </Button>
      )}
    </Flex>
  )
}
