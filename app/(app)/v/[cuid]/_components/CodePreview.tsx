'use client'

import { FileHighlight, FileJumpBar } from '@/components/gist-files'
import { toaster } from '@/components/ui/toaster'
import type { RenderedPasteFile } from '@/libs/dal/paste'
import type { Content } from '@/libs/validation/paste'
import { Box, Button, Card, Stack } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useEffect, useId, useRef, useState } from 'react'
import { useLineReview } from '@/components/comments/LineReview'
import { HiOutlineChatBubbleLeftRight } from 'react-icons/hi2'
import InlineCode from './InlineCode'
import styles from './CodePreview.module.css'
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
  return (
    <Stack gap="4">
      {files.length > 1 && (
        <FileJumpBar prefix={prefix} files={files}>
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
        </FileJumpBar>
      )}
      {files.map((file, i) => (
        <FileCard
          key={file.id || file.filename || i}
          id={prefix + i}
          file={file}
          commentable={commentable}
          rawHref={
            pasteId
              ? `/v/${pasteId}/raw${file.filename ? '?filename=' + encodeURIComponent(file.filename) : ''}`
              : undefined
          }
        />
      ))}
    </Stack>
  )
}

function FileCard({
  file,
  id,
  rawHref,
  commentable
}: {
  file: Content | RenderedPasteFile
  id: string
  rawHref?: string
  commentable?: boolean
}) {
  const t = useTranslations('code-preview')
  const tc = useTranslations('comments')
  const review = useLineReview()
  const [hidden, setHidden] = useState(false)
  const inline = commentable && file.filename && review && 'tokens' in file
  const target = review?.target
  const active =
    target &&
    review.threads.get(target.threadId)?.file?.filename === file.filename
      ? target
      : undefined
  useEffect(() => {
    if (!active) return
    const frame = requestAnimationFrame(() => setHidden(false))
    return () => cancelAnimationFrame(frame)
  }, [active])
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = useCopy()
  const lines = file.content.split('\n').length
  return (
    <Card.Root
      variant="outline"
      bg="bg.panel"
      rounded="xl"
      overflow="hidden"
      id={id}
      tabIndex={-1}
      scrollMarginTop="20"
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
      {inline ? (
        <InlineCode
          key={review.revision}
          review={review}
          file={file}
          hidden={hidden}
          active={active}
        />
      ) : (
        <Box className={styles['code-preview']}>
          <LineNumbers lines={lines} />
          <Box flex="1" minW="0" overflowX="auto" px="4" py="3.5">
            {'renderedHtml' in file && file.renderedHtml ? (
              <Box dangerouslySetInnerHTML={{ __html: file.renderedHtml }} />
            ) : (
              <FileHighlight content={file.content} syntax={file.syntax} />
            )}
          </Box>
        </Box>
      )}
      {commentable && file.filename && (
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
