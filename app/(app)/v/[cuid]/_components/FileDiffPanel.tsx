'use client'

import {
  buildDiffDecorations,
  mergeTokensWithWordDiff,
  type DiffRow,
  type FileDiffEntry,
  type FileDiffSyntaxTokens,
  type InlineDiffSegment,
  type RevisionDiffTokensMap,
  type ShikiDiffToken
} from '@/libs/diff'
import { getDisplayNameByLanguageID } from '@/libs/shiki/languages'
import { classNames } from '@/utils/helper'
import { Badge, Box, Button, Flex, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useMemo, useState, type CSSProperties } from 'react'
import { HiChevronDown, HiChevronRight } from 'react-icons/hi2'
import styles from './FileDiffPanel.module.css'

type DiffViewMode = 'unified' | 'split'

const statuses = {
  added: ['A', 'green'],
  modified: ['M', 'teal'],
  renamed: ['R', 'blue'],
  deleted: ['D', 'red'],
  unchanged: ['', 'gray']
} as const

function filename(entry: FileDiffEntry) {
  return (
    entry.newFilename ||
    entry.oldFilename ||
    getDisplayNameByLanguageID(entry.newSyntax || entry.oldSyntax || 'text')
  )
}

function resolveLineTokens(
  row: DiffRow,
  fileTokens?: FileDiffSyntaxTokens
): ShikiDiffToken[] | null {
  if (!fileTokens) return null
  if (row.type === 'del') {
    if (!row.oldLine || !fileTokens.oldLines) return null
    return fileTokens.oldLines[row.oldLine - 1] ?? null
  }
  if (row.newLine && fileTokens.newLines) {
    return fileTokens.newLines[row.newLine - 1] ?? null
  }
  if (row.oldLine && fileTokens.oldLines) {
    return fileTokens.oldLines[row.oldLine - 1] ?? null
  }
  return null
}

function tokenStyle(
  lightColor?: string,
  darkColor?: string,
  fontStyle?: number
): CSSProperties | undefined {
  if (!lightColor && !darkColor && !fontStyle) return undefined
  const css: CSSProperties & {
    '--shiki-light'?: string
    '--shiki-dark'?: string
  } = {}
  if (lightColor) css['--shiki-light'] = lightColor
  if (darkColor) css['--shiki-dark'] = darkColor
  if (fontStyle) {
    if (fontStyle & 1) css.fontStyle = 'italic'
    if (fontStyle & 2) css.fontWeight = 'bold'
    if (fontStyle & 4) css.textDecoration = 'underline'
  }
  return css
}

function DiffLineContent({
  row,
  tokens,
  segments,
  wordDiff
}: {
  row: DiffRow
  tokens: ShikiDiffToken[] | null
  segments?: InlineDiffSegment[]
  wordDiff: boolean
}) {
  const activeSegments = wordDiff ? segments : undefined
  const slices = mergeTokensWithWordDiff(tokens, row.text, activeSegments)

  if (slices.length === 0) {
    return <> </>
  }

  const markClass =
    row.type === 'add'
      ? styles.wordAdd
      : row.type === 'del'
        ? styles.wordDel
        : undefined

  return (
    <>
      {slices.map((slice, idx) => {
        const style = tokenStyle(
          slice.lightColor,
          slice.darkColor,
          slice.fontStyle
        )
        const hasTokenStyle = Boolean(style)
        if (slice.changed && markClass) {
          return (
            <mark key={idx} className={markClass}>
              {hasTokenStyle ? (
                <span className={styles.token} style={style}>
                  {slice.text}
                </span>
              ) : (
                slice.text
              )}
            </mark>
          )
        }
        if (hasTokenStyle) {
          return (
            <span key={idx} className={styles.token} style={style}>
              {slice.text}
            </span>
          )
        }
        return <span key={idx}>{slice.text}</span>
      })}
    </>
  )
}

export function FileDiffPanel({
  entries,
  syntaxTokens,
  isHighlighting = false
}: {
  entries: FileDiffEntry[]
  syntaxTokens?: RevisionDiffTokensMap
  isHighlighting?: boolean
}) {
  const t = useTranslations('code-preview.revisions')
  const [filter, setFilter] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<DiffViewMode>('unified')
  const [wordDiff, setWordDiff] = useState(true)

  const changes = entries.filter((entry) => entry.status !== 'unchanged')
  if (!changes.length) {
    return (
      <Text p="5" fontSize="sm" color="fg.muted">
        {t('no_diff')}
      </Text>
    )
  }

  return (
    <Box minW="0">
      <Flex
        align="center"
        justify="space-between"
        wrap="wrap"
        gap="2"
        px="3.5"
        py="2.5"
        borderBottomWidth="1px"
        borderColor="border"
      >
        <Flex
          gap="1.5"
          overflowX="auto"
          py="0.5"
          px="1"
          mx="-1"
          minW="0"
          flex="1 1 220px"
        >
          <Button
            type="button"
            size="xs"
            variant={!filter ? 'subtle' : 'ghost'}
            colorPalette="teal"
            rounded="full"
            flexShrink={0}
            onClick={() => setFilter(null)}
            aria-pressed={!filter}
          >
            {t('all', { count: changes.length })}
          </Button>
          {changes.map((entry) => (
            <Button
              key={entry.key}
              type="button"
              size="xs"
              colorPalette={statuses[entry.status][1]}
              rounded="full"
              flexShrink={0}
              variant={filter === entry.key ? 'subtle' : 'outline'}
              aria-pressed={filter === entry.key}
              onClick={() => setFilter(entry.key)}
              fontFamily="mono"
              maxW="52"
              title={filename(entry)}
            >
              {statuses[entry.status][0]}{' '}
              <Text as="span" truncate>
                {filename(entry)}
              </Text>
            </Button>
          ))}
        </Flex>

        <Flex align="center" gap="2" flexShrink={0} wrap="wrap">
          {isHighlighting && (
            <Text fontSize="xs" fontFamily="mono" color="fg.subtle">
              {t('highlighting')}
            </Text>
          )}
          <Flex
            role="group"
            aria-label={t('diff_view_label')}
            align="center"
            gap="0.5"
            p="0.5"
            rounded="lg"
            bg="bg.subtle"
            borderWidth="1px"
            borderColor="border"
          >
            <Button
              type="button"
              size="xs"
              rounded="md"
              variant={viewMode === 'unified' ? 'subtle' : 'ghost'}
              colorPalette={viewMode === 'unified' ? 'teal' : 'gray'}
              color={viewMode === 'unified' ? 'teal.fg' : 'fg.muted'}
              aria-pressed={viewMode === 'unified'}
              data-testid="diff-view-unified"
              onClick={() => setViewMode('unified')}
            >
              {t('view_unified')}
            </Button>
            <Button
              type="button"
              size="xs"
              rounded="md"
              variant={viewMode === 'split' ? 'subtle' : 'ghost'}
              colorPalette={viewMode === 'split' ? 'teal' : 'gray'}
              color={viewMode === 'split' ? 'teal.fg' : 'fg.muted'}
              aria-pressed={viewMode === 'split'}
              data-testid="diff-view-split"
              onClick={() => setViewMode('split')}
            >
              {t('view_split')}
            </Button>
          </Flex>

          <Button
            type="button"
            size="xs"
            rounded="lg"
            variant={wordDiff ? 'subtle' : 'outline'}
            colorPalette={wordDiff ? 'teal' : 'gray'}
            aria-pressed={wordDiff}
            data-testid="diff-word-toggle"
            onClick={() => setWordDiff((prev) => !prev)}
          >
            {t('word_diff')}
          </Button>
        </Flex>
      </Flex>

      {changes.map((entry) => (
        <Box key={entry.key} hidden={!!filter && filter !== entry.key}>
          <FileDiff
            entry={entry}
            fileTokens={syntaxTokens?.[entry.key]}
            viewMode={viewMode}
            wordDiff={wordDiff}
          />
        </Box>
      ))}
    </Box>
  )
}

const ROW_BATCH = 300

function FileDiff({
  entry,
  fileTokens,
  viewMode,
  wordDiff
}: {
  entry: FileDiffEntry
  fileTokens?: FileDiffSyntaxTokens
  viewMode: DiffViewMode
  wordDiff: boolean
}) {
  const t = useTranslations('code-preview.revisions')
  const [rowLimit, setRowLimit] = useState(ROW_BATCH)
  const [open, setOpen] = useState(true)
  const [letter, color] = statuses[entry.status]
  const { added, removed, rows } = entry.diff

  const label =
    (entry.status === 'renamed' ? entry.oldFilename + ' → ' : '') +
    filename(entry)

  const syntaxId = entry.newSyntax || entry.oldSyntax || 'text'
  const languageLabel = getDisplayNameByLanguageID(syntaxId)

  const { rowSegments, splitRows } = useMemo(
    () => buildDiffDecorations(rows),
    [rows]
  )

  const totalVisibleItems =
    viewMode === 'split' ? splitRows.length : rows.length

  return (
    <Box
      borderTopWidth="1px"
      borderColor="border"
      _first={{ borderTopWidth: 0 }}
    >
      <Button
        type="button"
        variant="ghost"
        rounded="none"
        w="full"
        size="sm"
        fontFamily="mono"
        fontSize="xs"
        bg="bg.subtle"
        focusVisibleRing="inside"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? <HiChevronDown /> : <HiChevronRight />}
        <Text as="span" color={color + '.fg'} aria-label={t(entry.status)}>
          {letter}
        </Text>
        <Text as="span" me="auto" truncate title={label}>
          {label}
        </Text>
        <Badge
          size="xs"
          variant="outline"
          colorPalette="gray"
          fontFamily="mono"
          fontWeight="normal"
        >
          {languageLabel}
        </Badge>
        {fileTokens?.fallback && (
          <Badge
            size="xs"
            variant="subtle"
            colorPalette="gray"
            fontFamily="mono"
            fontWeight="normal"
          >
            {t('plain_fallback')}
          </Badge>
        )}
        <Text as="span" color="green.fg" fontVariantNumeric="tabular-nums">
          +{added}
        </Text>
        <Text as="span" color="red.fg" fontVariantNumeric="tabular-nums">
          −{removed}
        </Text>
      </Button>

      {open && (
        <Box maxH="32rem" overflow="auto" className={styles.diffSurface}>
          {entry.oldSyntax &&
            entry.newSyntax &&
            entry.oldSyntax !== entry.newSyntax && (
              <Text px="3" py="1" fontSize="xs" color="fg.muted">
                {entry.oldSyntax} → {entry.newSyntax}
              </Text>
            )}

          {!rows.length ? (
            <Text px="4" py="3" fontSize="xs" color="fg.muted">
              {t(entry.status === 'renamed' ? 'rename_only' : 'no_diff')}
            </Text>
          ) : viewMode === 'unified' ? (
            <table
              className={styles.unifiedTable}
              aria-label={label}
              data-diff-view="unified"
            >
              <tbody>
                {rows.slice(0, rowLimit).map((row, i) => {
                  const rowTokens = resolveLineTokens(row, fileTokens)
                  const segments = rowSegments.get(i)
                  return (
                    <tr
                      key={i}
                      className={classNames(
                        styles.row,
                        row.type === 'add' && styles.rowAdd,
                        row.type === 'del' && styles.rowDel
                      )}
                    >
                      <td className={styles.lnCell}>{row.oldLine ?? ''}</td>
                      <td
                        className={classNames(styles.lnCell, styles.lnNewCell)}
                      >
                        {row.newLine ?? ''}
                      </td>
                      <td
                        className={classNames(
                          styles.signCell,
                          row.type === 'add'
                            ? styles.signAdd
                            : row.type === 'del'
                              ? styles.signDel
                              : styles.signCtx
                        )}
                      >
                        {row.type === 'add'
                          ? '+'
                          : row.type === 'del'
                            ? '-'
                            : ' '}
                      </td>
                      <td className={styles.codeCell}>
                        <DiffLineContent
                          row={row}
                          tokens={rowTokens}
                          segments={segments}
                          wordDiff={wordDiff}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : (
            <table
              className={styles.splitTable}
              aria-label={label}
              data-diff-view="split"
            >
              <colgroup>
                <col className={styles.colLn} />
                <col className={styles.colSign} />
                <col className={styles.colCode} />
                <col className={styles.colLn} />
                <col className={styles.colSign} />
                <col className={styles.colCode} />
              </colgroup>
              <tbody>
                {splitRows.slice(0, rowLimit).map((pair, i) => {
                  const leftTokens = pair.left
                    ? resolveLineTokens(pair.left, fileTokens)
                    : null
                  const rightTokens = pair.right
                    ? resolveLineTokens(pair.right, fileTokens)
                    : null
                  const leftIsDel = pair.left?.type === 'del'
                  const rightIsAdd = pair.right?.type === 'add'

                  return (
                    <tr key={i} className={styles.row}>
                      <td
                        className={classNames(
                          styles.lnCell,
                          styles.lnNewCell,
                          leftIsDel && styles.splitGutterDel,
                          !pair.left && styles.splitEmpty
                        )}
                      >
                        {pair.left?.oldLine ?? ''}
                      </td>
                      <td
                        className={classNames(
                          styles.signCell,
                          leftIsDel && styles.splitCellDel,
                          leftIsDel ? styles.signDel : styles.signCtx,
                          !pair.left && styles.splitEmpty
                        )}
                      >
                        {leftIsDel ? '-' : ' '}
                      </td>
                      <td
                        className={classNames(
                          styles.splitCodeCell,
                          leftIsDel && styles.splitCellDel,
                          !pair.left && styles.splitEmpty
                        )}
                      >
                        {pair.left ? (
                          <DiffLineContent
                            row={pair.left}
                            tokens={leftTokens}
                            segments={pair.leftSegments}
                            wordDiff={wordDiff}
                          />
                        ) : null}
                      </td>

                      <td
                        className={classNames(
                          styles.lnCell,
                          styles.lnNewCell,
                          styles.splitDivider,
                          rightIsAdd && styles.splitGutterAdd,
                          !pair.right && styles.splitEmpty
                        )}
                      >
                        {pair.right?.newLine ?? ''}
                      </td>
                      <td
                        className={classNames(
                          styles.signCell,
                          rightIsAdd && styles.splitCellAdd,
                          rightIsAdd ? styles.signAdd : styles.signCtx,
                          !pair.right && styles.splitEmpty
                        )}
                      >
                        {rightIsAdd ? '+' : ' '}
                      </td>
                      <td
                        className={classNames(
                          styles.splitCodeCell,
                          rightIsAdd && styles.splitCellAdd,
                          !pair.right && styles.splitEmpty
                        )}
                      >
                        {pair.right ? (
                          <DiffLineContent
                            row={pair.right}
                            tokens={rightTokens}
                            segments={pair.rightSegments}
                            wordDiff={wordDiff}
                          />
                        ) : null}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          {totalVisibleItems > rowLimit && (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              w="full"
              rounded="none"
              colorPalette="teal"
              focusVisibleRing="inside"
              onClick={() => setRowLimit((n) => n + ROW_BATCH)}
            >
              {t('more', {
                count: Math.min(totalVisibleItems - rowLimit, ROW_BATCH)
              })}
            </Button>
          )}
        </Box>
      )}
    </Box>
  )
}
