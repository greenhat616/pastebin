'use client'

import BuiltinComposerLazy from '@/components/comments/BuiltinComposerLazy'
import InlineThread from '@/components/comments/InlineThread'
import type { Review } from '@/components/comments/LineReview'
import { lineLabel, type LineThread } from '@/libs/comments/lines'
import { MAX_LINE_SPAN } from '@/libs/comments/shared'
import type { LineRange } from '@/libs/comments/types'
import type { RenderedPasteFile } from '@/libs/dal/paste'
import {
  computeFoldRegions,
  findEnclosingFoldStarts,
  type FoldRegion
} from '@/libs/folding'
import { Link, useRouter } from '@/libs/navigation'
import { Box, Button, Flex, Input, Stack, Table, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  HiChevronDown,
  HiChevronRight,
  HiOutlineChatBubbleLeftRight
} from 'react-icons/hi2'
import styles from './CodePreview.module.css'
import { tokenStyle } from './shiki/tokenStyle'

type Props = {
  file: RenderedPasteFile
  review?: Review
  commentable?: boolean
  hidden: boolean
  active?: Review['target']
  truncateAt: number | null
  expandedFull: boolean
  onToggleFull: () => void
}

export default function InlineCode({
  file,
  review,
  commentable = false,
  hidden,
  active,
  truncateAt,
  expandedFull,
  onToggleFull
}: Props) {
  const t = useTranslations('comments')
  const tf = useTranslations('code-preview')
  const router = useRouter()
  const lines = useMemo(() => file.content.split(/\r?\n/), [file.content])
  const regions = useMemo(
    () => computeFoldRegions(lines, file.syntax),
    [lines, file.syntax]
  )
  const [foldedStarts, setFoldedStarts] = useState<Set<number>>(() => new Set())

  const drag = useRef<number | null>(null)
  const [anchor, setAnchor] = useState<number>()
  const [selection, setSelection] = useState<LineRange>()
  const [preview, setPreview] = useState<LineRange>()

  const activeThread = active ? review?.threads.get(active.threadId) : undefined
  const activeLineRange = activeThread?.current

  // Auto-expand any folded code blocks enclosing a deep-linked comment target.
  useEffect(() => {
    if (!activeLineRange) return
    const enclosing = findEnclosingFoldStarts(
      regions,
      activeLineRange.lineStart,
      activeLineRange.lineEnd
    )
    if (!enclosing.length) return
    const frame = requestAnimationFrame(() => {
      setFoldedStarts((prev) => {
        let changed = false
        const next = new Set(prev)
        for (const start of enclosing) {
          if (next.delete(start)) changed = true
        }
        return changed ? next : prev
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [activeLineRange, regions])

  const isTruncated = Boolean(
    truncateAt && !expandedFull && lines.length > truncateAt
  )
  const visibleCount = isTruncated && truncateAt ? truncateAt : lines.length

  // Index threads for this file
  const threads = new Map<number, LineThread[]>()
  const fileThreads: LineThread[] = []
  const marked = new Set<number>()
  if (commentable && review) {
    for (const thread of review.threads.values()) {
      if (thread.file?.filename !== file.filename) continue
      fileThreads.push(thread)
      const end = thread.current?.lineEnd ?? 0
      const entries = threads.get(end) ?? []
      entries.push(thread)
      threads.set(end, entries)
      if (thread.current && !thread.root?.resolved) {
        for (let i = thread.current.lineStart; i <= end; i++) marked.add(i)
      }
    }
  }

  // Compute visible foldable starts & hidden line ranges (nested folds roll into outermost folded region)
  const regionByStart = new Map<number, FoldRegion>()
  const hiddenLines = new Set<number>()
  const placeholderAfter = new Map<number, FoldRegion>()
  for (const r of regions) {
    if (isTruncated && r.end > visibleCount) continue
    regionByStart.set(r.start, r)
    if (foldedStarts.has(r.start) && !hiddenLines.has(r.start)) {
      placeholderAfter.set(r.start, r)
      for (let ln = r.start + 1; ln <= r.end; ln++) {
        hiddenLines.add(ln)
      }
    }
  }

  const highlight = active && activeLineRange
  const range = preview ?? selection ?? highlight

  function toggleFold(start: number) {
    setFoldedStarts((prev) => {
      const next = new Set(prev)
      if (next.has(start)) next.delete(start)
      else next.add(start)
      return next
    })
  }

  function expandRegionAndJump(region: FoldRegion, thread: LineThread) {
    setFoldedStarts((prev) => {
      if (!prev.has(region.start)) return prev
      const next = new Set(prev)
      next.delete(region.start)
      return next
    })
    const jumpTarget = thread.root ?? thread.replies[0]
    if (jumpTarget) review?.jump(jumpTarget)
  }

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
    if (!review) return null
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
    if (!commentable || !review) return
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

  for (let index = 0; index < visibleCount; index++) {
    const n = index + 1
    if (hiddenLines.has(n)) continue

    const text = lines[index]
    const selected =
      commentable &&
      !hidden &&
      range &&
      n >= range.lineStart &&
      n <= range.lineEnd
    const tokens = file.tokens?.[index]
    const region = regionByStart.get(n)
    const isFolded = region ? placeholderAfter.has(n) : false

    rows.push(
      <tr
        key={n}
        className={styles.row}
        data-line={n}
        data-selected={selected || undefined}
        data-marked={(commentable && !hidden && marked.has(n)) || undefined}
      >
        <td className={styles.gutter}>
          <div className={styles['gutter-inner']}>
            {!commentable || !review || hidden ? (
              <span className={styles['line-num']}>{n}</span>
            ) : (
              <button
                type="button"
                data-line-comment
                className={styles['line-btn']}
                aria-label={t('comment_line', { line: n })}
                title={t('select_lines')}
                tabIndex={n === 1 ? 0 : -1}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
                  const table = e.currentTarget.closest('table')
                  const buttons = Array.from(
                    table?.querySelectorAll<HTMLButtonElement>(
                      'button[data-line-comment]'
                    ) ?? []
                  )
                  const idx = buttons.indexOf(e.currentTarget)
                  const button =
                    idx >= 0
                      ? buttons[idx + (e.key === 'ArrowUp' ? -1 : 1)]
                      : undefined
                  if (!button) return
                  const nextLine = Number(
                    button.closest('tr')?.getAttribute('data-line')
                  )
                  e.preventDefault()
                  button.focus()
                  if (e.shiftKey && nextLine) pick(anchor ?? n, nextLine)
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
            <span className={styles['fold-slot']}>
              {region && (
                <button
                  type="button"
                  className={styles['fold-btn']}
                  aria-expanded={!isFolded}
                  aria-label={tf(
                    isFolded ? 'folding.expand_block' : 'folding.fold_block',
                    { start: region.start, end: region.end }
                  )}
                  title={tf(
                    isFolded ? 'folding.expand_block' : 'folding.fold_block',
                    { start: region.start, end: region.end }
                  )}
                  onClick={() => toggleFold(region.start)}
                >
                  {isFolded ? (
                    <HiChevronRight size={12} aria-hidden="true" />
                  ) : (
                    <HiChevronDown size={12} aria-hidden="true" />
                  )}
                </button>
              )}
            </span>
          </div>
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
          {region && isFolded && (
            <button
              type="button"
              className={styles['inline-fold-chip']}
              aria-label={tf('folding.expand_block', {
                start: region.start,
                end: region.end
              })}
              onClick={() => toggleFold(region.start)}
            >
              ···
            </button>
          )}
        </td>
      </tr>
    )

    // Folded region placeholder bar (with Teal unresolved comment badge coupling)
    const foldedRegion = placeholderAfter.get(n)
    if (foldedRegion) {
      const hiddenCount = foldedRegion.end - foldedRegion.start
      const openInside =
        commentable && !hidden
          ? fileThreads.filter(
              (th) =>
                th.current &&
                !th.root?.resolved &&
                th.current.lineEnd > foldedRegion.start &&
                th.current.lineStart <= foldedRegion.end
            )
          : []
      rows.push(
        <tr
          key={'fold-' + foldedRegion.start}
          className={styles['fold-placeholder-row']}
          data-has-open={openInside.length > 0 || undefined}
          data-testid={`fold-placeholder-${foldedRegion.start}`}
        >
          <td className={styles['fold-placeholder-gutter']} aria-hidden="true">
            ···
          </td>
          <td className={styles['fold-placeholder-cell']}>
            <Box className={styles['fold-placeholder-sticky']}>
              <Button
                type="button"
                size="xs"
                h="6"
                px="2"
                variant="outline"
                bg="bg.panel"
                color="fg.muted"
                _hover={{
                  borderColor: 'teal.solid',
                  color: 'teal.fg',
                  bg: 'teal.subtle'
                }}
                onClick={() => toggleFold(foldedRegion.start)}
              >
                ··· {tf('folding.folded_lines', { count: hiddenCount })} ···
              </Button>
              <Text as="span" fontFamily="mono" fontSize="xs" color="fg.subtle">
                L{foldedRegion.start + 1}–L{foldedRegion.end}
              </Text>
              {openInside.length > 0 && (
                <Button
                  type="button"
                  size="xs"
                  h="6"
                  px="2.5"
                  rounded="full"
                  variant="subtle"
                  colorPalette="teal"
                  onClick={() =>
                    expandRegionAndJump(foldedRegion, openInside[0])
                  }
                >
                  <HiOutlineChatBubbleLeftRight aria-hidden="true" />
                  {tf('folding.unresolved_comments', {
                    count: openInside.length
                  })}
                </Button>
              )}
            </Box>
          </td>
        </tr>
      )
    }

    drawers(n)
  }

  const remaining =
    truncateAt && lines.length > truncateAt ? lines.length - truncateAt : 0

  const tableBox = (
    <Box overflowX="auto" css={{ containerType: 'inline-size' }} py="3.5">
      <Table.Root native unstyled className={styles.lines}>
        <tbody>{rows}</tbody>
      </Table.Root>
    </Box>
  )

  return (
    <Box>
      {isTruncated ? (
        <Box className={styles['truncation-wrap']}>
          {tableBox}
          <Box className={styles['truncation-fade']} aria-hidden="true" />
        </Box>
      ) : (
        tableBox
      )}
      {remaining > 0 && (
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
          <Flex
            align="center"
            wrap="wrap"
            gap="2"
            fontSize="xs"
            color="fg.muted"
          >
            {isTruncated ? (
              <>
                <Text as="span" fontWeight="medium" color="fg">
                  {tf('folding.truncated_summary', {
                    shown: truncateAt!,
                    total: lines.length
                  })}
                </Text>
                <Text as="span" color="fg.subtle" hideBelow="sm">
                  · {tf('folding.truncated_hint')}
                </Text>
              </>
            ) : (
              <Text as="span">{tf('lines', { count: lines.length })}</Text>
            )}
          </Flex>
          <Button
            type="button"
            size="xs"
            rounded="lg"
            colorPalette="teal"
            variant={isTruncated ? 'solid' : 'outline'}
            onClick={onToggleFull}
          >
            <HiChevronDown
              aria-hidden="true"
              style={{
                transform: isTruncated ? undefined : 'rotate(180deg)',
                transition: 'transform 160ms ease'
              }}
            />
            {isTruncated
              ? tf('folding.expand_remaining', { count: remaining })
              : tf('folding.collapse_long_file', { count: truncateAt! })}
          </Button>
        </Flex>
      )}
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
