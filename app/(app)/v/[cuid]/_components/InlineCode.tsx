'use client'

import BuiltinComposerLazy from '@/components/comments/BuiltinComposerLazy'
import InlineThread from '@/components/comments/InlineThread'
import type { Review } from '@/components/comments/LineReview'
import { lineLabel, type LineThread } from '@/libs/comments/lines'
import { MAX_LINE_SPAN } from '@/libs/comments/shared'
import type { LineRange } from '@/libs/comments/types'
import type { RenderedPasteFile } from '@/libs/dal/paste'
import { Link, useRouter } from '@/libs/navigation'
import { Box, Button, Flex, Input, Stack, Table, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useRef, useState, type ReactNode } from 'react'
import styles from './CodePreview.module.css'
import { tokenStyle } from './shiki/tokenStyle'

type Props = {
  file: RenderedPasteFile
  review: Review
  hidden: boolean
  active?: Review['target']
}

export default function InlineCode({ file, review, hidden, active }: Props) {
  const t = useTranslations('comments')
  const router = useRouter()
  const lines = file.content.split(/\r?\n/)
  const drag = useRef<number | null>(null)
  const [anchor, setAnchor] = useState<number>()
  const [selection, setSelection] = useState<LineRange>()
  const [preview, setPreview] = useState<LineRange>()
  const threads = new Map<number, LineThread[]>()
  const marked = new Set<number>()
  for (const thread of review.threads.values()) {
    if (thread.file?.filename !== file.filename) continue
    const end = thread.current?.lineEnd ?? 0
    const entries = threads.get(end) ?? []
    entries.push(thread)
    threads.set(end, entries)
    if (thread.current && !thread.root?.resolved)
      for (let i = thread.current.lineStart; i <= end; i++) marked.add(i)
  }
  const highlight = active && review.threads.get(active.threadId)?.current
  const range = preview ?? selection ?? highlight
  function between(from: number, to: number) {
    const end = Math.max(
      from - MAX_LINE_SPAN,
      Math.min(to, from + MAX_LINE_SPAN)
    )
    return { lineStart: Math.min(from, end), lineEnd: Math.max(from, end) }
  }
  function pick(from: number, to: number) {
    setAnchor(from)
    setSelection(between(from, to))
    setPreview(undefined)
  }
  function cancel() {
    setAnchor(undefined)
    setSelection(undefined)
  }
  function composer(linesRange: LineRange) {
    const { lineStart, lineEnd } = linesRange
    return (
      <Stack
        rounded="lg"
        p="3"
        bg="bg.panel"
        borderWidth="1px"
        borderColor="teal.muted"
        gap="2"
        minW="0"
      >
        <Flex align="center" wrap="wrap" gap="2">
          <Text
            color="teal.fg"
            fontFamily="mono"
            fontSize="sm"
            fontWeight="semibold"
          >
            {lineLabel(linesRange)}
          </Text>
          <LineInput
            key={'from' + lineStart}
            label={t('start_line')}
            value={lineStart}
            min={Math.max(1, lineEnd - MAX_LINE_SPAN)}
            max={lineEnd}
            onPick={(start) => pick(start, lineEnd)}
          />
          <Text color="fg.muted">–</Text>
          <LineInput
            key={'to' + lineEnd}
            label={t('end_line')}
            value={lineEnd}
            min={lineStart}
            max={Math.min(lines.length, lineStart + MAX_LINE_SPAN)}
            onPick={(end) => pick(lineStart, end)}
          />
          <Button ms="auto" size="xs" variant="ghost" onClick={cancel}>
            {t('cancel')}
          </Button>
        </Flex>
        {review.signedIn ? (
          <BuiltinComposerLazy
            pasteId={review.pasteId}
            revision={review.revision}
            file={{
              fileId: file.id,
              filename: file.filename,
              syntax: file.syntax
            }}
            lines={linesRange}
            initial=""
            onDone={() => {
              cancel()
              router.refresh()
            }}
          />
        ) : (
          <Button asChild colorPalette="teal" variant="surface">
            <Link
              href={
                '/auth/signin?callbackUrl=' +
                encodeURIComponent('/v/' + review.pasteId)
              }
            >
              {t('signin')}
            </Link>
          </Button>
        )}
      </Stack>
    )
  }
  const rows: ReactNode[] = []
  function drawer(key: string, children: ReactNode) {
    rows.push(
      <tr key={key} hidden={hidden}>
        <td colSpan={2}>
          <Box
            className={styles.drawer}
            bg="bg.subtle"
            px={{ base: '2', md: '4' }}
            py="2"
          >
            {children}
          </Box>
        </td>
      </tr>
    )
  }
  function drawers(n: number) {
    for (const thread of threads.get(n) ?? []) {
      drawer(
        'thread-' + thread.id,
        <InlineThread
          thread={thread}
          review={review}
          active={
            !hidden && active?.threadId === thread.id ? active : undefined
          }
        />
      )
    }
    if (selection?.lineEnd === n) drawer('draft', composer(selection))
  }
  drawers(0)
  lines.forEach((text, index) => {
    const n = index + 1
    const selected =
      !hidden && range && n >= range.lineStart && n <= range.lineEnd
    const tokens = file.tokens?.[index]
    rows.push(
      <tr
        key={n}
        className={styles.row}
        data-line={n}
        data-selected={selected || undefined}
        data-marked={(!hidden && marked.has(n)) || undefined}
      >
        <td className={styles.gutter}>
          {hidden ? (
            n
          ) : (
            <button
              type="button"
              aria-label={t('comment_line', { line: n })}
              title={t('select_lines')}
              tabIndex={n === 1 ? 0 : -1}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
                const next = n + (e.key === 'ArrowUp' ? -1 : 1)
                const button = e.currentTarget
                  .closest('table')
                  ?.querySelector<HTMLButtonElement>(
                    'tr[data-line="' + next + '"] button'
                  )
                if (!button) return
                e.preventDefault()
                button.focus()
                if (e.shiftKey) pick(anchor ?? n, next)
              }}
              onPointerDown={(e) => {
                if (e.button !== 0 || !e.isPrimary) return
                e.currentTarget.setPointerCapture(e.pointerId)
                drag.current = e.shiftKey && anchor ? anchor : n
                setPreview(between(drag.current, n))
              }}
              onPointerMove={(e) => {
                if (drag.current === null) return
                const row = document
                  .elementFromPoint(e.clientX, e.clientY)
                  ?.closest<HTMLTableRowElement>('tr[data-line]')
                if (
                  row &&
                  row.closest('table') === e.currentTarget.closest('table')
                )
                  setPreview(between(drag.current, Number(row.dataset.line)))
              }}
              onPointerUp={() => {
                if (drag.current === null) return
                const from = drag.current
                drag.current = null
                pick(
                  from,
                  preview
                    ? preview.lineStart === from
                      ? preview.lineEnd
                      : preview.lineStart
                    : n
                )
              }}
              onLostPointerCapture={() => {
                drag.current = null
                setPreview(undefined)
              }}
              onClick={(e) => {
                if (e.detail === 0) pick(e.shiftKey && anchor ? anchor : n, n)
              }}
            >
              {n}
            </button>
          )}
        </td>
        <td className={styles.code}>
          <code>
            {tokens?.length
              ? tokens.map((tok, i) => (
                  <span
                    key={i}
                    className={styles.token}
                    style={tokenStyle(
                      tok.lightColor,
                      tok.darkColor,
                      tok.fontStyle
                    )}
                  >
                    {tok.content}
                  </span>
                ))
              : text}
          </code>
        </td>
      </tr>
    )
    drawers(n)
  })
  return (
    <Box overflowX="auto" css={{ containerType: 'inline-size' }} py="3.5">
      <Table.Root native unstyled className={styles.lines}>
        <tbody>{rows}</tbody>
      </Table.Root>
    </Box>
  )
}

function LineInput({
  label,
  value,
  min,
  max,
  onPick
}: {
  label: string
  value: number
  min: number
  max: number
  onPick: (n: number) => void
}) {
  return (
    <Input
      type="number"
      inputMode="numeric"
      size="xs"
      w="4rem"
      aria-label={label}
      min={min}
      max={max}
      defaultValue={value}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
      onBlur={(e) => {
        const n = e.currentTarget.valueAsNumber
        if (Number.isInteger(n) && n >= min && n <= max) onPick(n)
        else e.currentTarget.value = String(value)
      }}
    />
  )
}
