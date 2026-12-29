'use client'

import { FileHighlight, FileJumpBar } from '@/components/gist-files'
import { useLineReview } from '@/components/comments/LineReview'
import { toaster } from '@/components/ui/toaster'
import type { RenderedPasteFile } from '@/libs/dal/paste'
import { getLongFileTruncationLimit } from '@/libs/folding'
import type { Content } from '@/libs/validation/paste'
import { Box, Button, Card, Flex, Stack, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  HiChevronDown,
  HiOutlineChatBubbleLeftRight,
  HiOutlineChevronUpDown
} from 'react-icons/hi2'
import styles from './CodePreview.module.css'
import InlineCode from './InlineCode'
import ShikiHeader from './shiki/Header'
import LineNumbers from './shiki/LineNumbers'

function useCopy() {
  const t = useTranslations('code-preview')
  return async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toaster.create({
        title: t('feedback.copy.success.title'),
        type: 'success'
      })
      return true
    } catch (err) {
      toaster.create({
        title: t('feedback.copy.fail.title'),
        description: t('feedback.copy.fail.description', {
          error: String(err)
        }),
        type: 'error'
      })
      return false
    }
  }
}

function getFileKey(file: Content | RenderedPasteFile, index: number): string {
  return file.id || file.filename || String(index)
}

export default function CodePreview({
  files,
  pasteId,
  commentable
}: {
  files: (Content | RenderedPasteFile)[]
  pasteId?: string
  commentable?: boolean
}) {
  const prefix = useId()
  const copy = useCopy()
  const t = useTranslations('code-preview')
  const review = useLineReview()
  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(
    () => new Set()
  )

  const fileKeys = useMemo(
    () => files.map((file, i) => getFileKey(file, i)),
    [files]
  )

  // Auto-expand collapsed target file card when a notification/comment deep-link fires.
  const targetFilename = review?.target
    ? review.threads.get(review.target.threadId)?.file?.filename
    : undefined
  useEffect(() => {
    if (!targetFilename) return
    const idx = files.findIndex((f) => f.filename === targetFilename)
    if (idx < 0) return
    const key = fileKeys[idx]
    const frame = requestAnimationFrame(() => {
      setCollapsedKeys((prev) => {
        if (!prev.has(key)) return prev
        const next = new Set(prev)
        next.delete(key)
        return next
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [targetFilename, files, fileKeys])

  const openCommentCounts = useMemo(() => {
    const counts = new Map<number, number>()
    if (!commentable || !review) return counts
    const indexByFilename = new Map<string, number>()
    files.forEach((f, i) => {
      if (f.filename) indexByFilename.set(f.filename, i)
    })
    for (const thread of review.threads.values()) {
      if (!thread.current || thread.root?.resolved) continue
      const name = thread.file?.filename
      if (!name) continue
      const idx = indexByFilename.get(name)
      if (idx !== undefined) {
        counts.set(idx, (counts.get(idx) ?? 0) + 1)
      }
    }
    return counts
  }, [commentable, review, files])

  const collapsedIndices = useMemo(() => {
    const indices = new Set<number>()
    fileKeys.forEach((key, i) => {
      if (collapsedKeys.has(key)) indices.add(i)
    })
    return indices
  }, [fileKeys, collapsedKeys])

  const allCollapsed =
    files.length > 0 && collapsedIndices.size === files.length

  function toggleFile(key: string) {
    setCollapsedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function expandIndex(index: number) {
    const key = fileKeys[index]
    if (!key) return
    setCollapsedKeys((prev) => {
      if (!prev.has(key)) return prev
      const next = new Set(prev)
      next.delete(key)
      return next
    })
  }

  function toggleAllFiles() {
    setCollapsedKeys(allCollapsed ? new Set() : new Set(fileKeys))
  }

  return (
    <Stack gap="4">
      {files.length > 1 && (
        <FileJumpBar
          prefix={prefix}
          files={files}
          collapsed={collapsedIndices}
          openCommentCounts={openCommentCounts}
          onJump={expandIndex}
        >
          <Flex align="center" gap="1.5" flexShrink="0">
            <Button
              type="button"
              size="xs"
              variant="outline"
              colorPalette="teal"
              onClick={toggleAllFiles}
            >
              <HiOutlineChevronUpDown aria-hidden="true" />
              {t(allCollapsed ? 'folding.expand_all' : 'folding.fold_all')}
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() =>
                void copy(
                  files
                    .map(
                      (file) => '--- ' + file.filename + ' ---\n' + file.content
                    )
                    .join('\n\n')
                )
              }
            >
              {t('actions.copy_all')}
            </Button>
          </Flex>
        </FileJumpBar>
      )}
      {files.map((file, i) => {
        const key = fileKeys[i]
        return (
          <FileCard
            key={key}
            id={prefix + i}
            file={file}
            fileCount={files.length}
            commentable={commentable}
            collapsed={collapsedKeys.has(key)}
            openCommentCount={openCommentCounts.get(i) ?? 0}
            onToggleCollapse={() => toggleFile(key)}
            rawHref={
              pasteId
                ? `/v/${pasteId}/raw${file.filename ? '?filename=' + encodeURIComponent(file.filename) : ''}`
                : undefined
            }
          />
        )
      })}
    </Stack>
  )
}

function FileCard({
  file,
  id,
  fileCount,
  rawHref,
  commentable,
  collapsed,
  openCommentCount,
  onToggleCollapse
}: {
  file: Content | RenderedPasteFile
  id: string
  fileCount: number
  rawHref?: string
  commentable?: boolean
  collapsed: boolean
  openCommentCount: number
  onToggleCollapse: () => void
}) {
  const t = useTranslations('code-preview')
  const tc = useTranslations('comments')
  const review = useLineReview()
  const [hidden, setHidden] = useState(false)
  const hasTokens = 'tokens' in file
  const inline = Boolean(commentable && file.filename && review && hasTokens)
  const target = review?.target
  const activeThread = target ? review?.threads.get(target.threadId) : undefined
  const active =
    target && activeThread?.file?.filename === file.filename
      ? target
      : undefined

  const splitLines = useMemo(() => file.content.split(/\r?\n/), [file.content])
  const lines = splitLines.length
  const truncateAt = getLongFileTruncationLimit(lines, fileCount)
  const [expandedFull, setExpandedFull] = useState(false)

  // Deep-link to a comment on this file automatically exits pure reading & expands L3 truncation.
  useEffect(() => {
    if (!active) return
    const targetEnd = activeThread?.current?.lineEnd ?? 0
    const needsFull = Boolean(truncateAt && targetEnd > truncateAt)
    const frame = requestAnimationFrame(() => {
      setHidden(false)
      if (needsFull) setExpandedFull(true)
    })
    return () => cancelAnimationFrame(frame)
  }, [active, activeThread, truncateAt])

  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = useCopy()

  const fallbackTruncated = Boolean(
    truncateAt && !expandedFull && lines > truncateAt
  )
  const fallbackContent =
    fallbackTruncated && truncateAt
      ? splitLines.slice(0, truncateAt).join('\n')
      : file.content
  const fallbackLines = fallbackTruncated && truncateAt ? truncateAt : lines
  const fallbackRemaining =
    truncateAt && lines > truncateAt ? lines - truncateAt : 0

  return (
    <Card.Root
      variant="outline"
      bg="bg.panel"
      rounded="xl"
      overflow="hidden"
      id={id}
      tabIndex={-1}
      scrollMarginTop="20"
      data-collapsed={collapsed || undefined}
      _focus={{ outline: 'none' }}
      _focusVisible={{
        outline: '2px solid',
        outlineColor: 'teal.focusRing',
        outlineOffset: '2px'
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
    >
      <ShikiHeader
        collapsed={collapsed}
        onToggleCollapse={onToggleCollapse}
        openCommentCount={hidden ? 0 : openCommentCount}
        toggle={
          inline && (
            <Button
              size="xs"
              h="6"
              px="2"
              variant={hidden ? 'ghost' : 'subtle'}
              colorPalette="teal"
              aria-pressed={!hidden}
              aria-label={tc(hidden ? 'show_inline' : 'hide_inline')}
              title={tc(hidden ? 'show_inline' : 'hide_inline')}
              onClick={() => setHidden(!hidden)}
            >
              <HiOutlineChatBubbleLeftRight />
              <Box as="span" hideBelow="md">
                {tc(hidden ? 'show_inline' : 'hide_inline')}
              </Box>
            </Button>
          )
        }
        lang={file.syntax}
        filename={file.filename}
        lines={lines}
        rawHref={rawHref}
        active={hover || focus}
        copied={copied}
        onCopyClick={async () => {
          if (await copy(file.content)) {
            setCopied(true)
            clearTimeout(timer.current)
            timer.current = setTimeout(() => setCopied(false), 1800)
          }
        }}
      />
      {!collapsed &&
        (hasTokens ? (
          <InlineCode
            key={review?.revision ?? file.filename}
            review={inline ? (review ?? undefined) : undefined}
            commentable={inline}
            file={file}
            hidden={hidden}
            active={active}
            truncateAt={truncateAt}
            expandedFull={expandedFull}
            onToggleFull={() => setExpandedFull((v) => !v)}
          />
        ) : (
          <Box>
            <Box
              className={
                fallbackTruncated ? styles['truncation-wrap'] : undefined
              }
              maxH={
                fallbackTruncated && 'renderedHtml' in file && file.renderedHtml
                  ? '360px'
                  : undefined
              }
              overflow={
                fallbackTruncated && 'renderedHtml' in file && file.renderedHtml
                  ? 'hidden'
                  : undefined
              }
            >
              <Box className={styles['code-preview']}>
                <LineNumbers lines={fallbackLines} />
                <Box flex="1" minW="0" overflowX="auto" px="4" py="3.5">
                  {'renderedHtml' in file && file.renderedHtml ? (
                    <Box
                      dangerouslySetInnerHTML={{ __html: file.renderedHtml }}
                    />
                  ) : (
                    <FileHighlight
                      content={fallbackContent}
                      syntax={file.syntax}
                    />
                  )}
                </Box>
              </Box>
              {fallbackTruncated && (
                <Box className={styles['truncation-fade']} aria-hidden="true" />
              )}
            </Box>
            {fallbackRemaining > 0 && (
              <Flex
                align="center"
                justify="space-between"
                wrap="wrap"
                gap="3"
                px="3.5"
                py="2.5"
                bg="bg.subtle"
                borderTopWidth="1px"
                borderColor="border"
                data-testid="long-file-truncation-bar"
              >
                <Text fontSize="xs" color="fg.muted">
                  {fallbackTruncated
                    ? t('folding.truncated_summary', {
                        shown: truncateAt!,
                        total: lines
                      })
                    : t('lines', { count: lines })}
                </Text>
                <Button
                  type="button"
                  size="xs"
                  rounded="lg"
                  colorPalette="teal"
                  variant={fallbackTruncated ? 'solid' : 'outline'}
                  onClick={() => setExpandedFull((v) => !v)}
                >
                  <HiChevronDown
                    aria-hidden="true"
                    style={{
                      transform: fallbackTruncated
                        ? undefined
                        : 'rotate(180deg)',
                      transition: 'transform 160ms ease'
                    }}
                  />
                  {fallbackTruncated
                    ? t('folding.expand_remaining', {
                        count: fallbackRemaining
                      })
                    : t('folding.collapse_long_file', { count: truncateAt! })}
                </Button>
              </Flex>
            )}
          </Box>
        ))}
      {!collapsed && commentable && file.filename && (
        <Box
          borderTopWidth="1px"
          borderColor="border"
          bg="bg.subtle/40"
          px="3"
          py="1.5"
          textAlign="end"
        >
          <Button
            size="xs"
            colorPalette="gray"
            variant="ghost"
            color="fg.muted"
            _hover={{ color: 'teal.fg', bg: 'teal.subtle' }}
            onClick={() => {
              const section = document.getElementById('discussion')
              section?.dispatchEvent(
                new CustomEvent('comment-file', { detail: file.filename })
              )
            }}
          >
            {t('comment_file')}
          </Button>
        </Box>
      )}
    </Card.Root>
  )
}
