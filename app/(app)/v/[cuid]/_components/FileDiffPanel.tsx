'use client'

import type { FileDiffEntry } from '@/libs/diff'
import { getDisplayNameByLanguageID } from '@/libs/shiki/languages'
import { Box, Button, Flex, Text, chakra } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { HiChevronDown, HiChevronRight } from 'react-icons/hi2'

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

export function FileDiffPanel({ entries }: { entries: FileDiffEntry[] }) {
  const t = useTranslations('code-preview.revisions')
  const [filter, setFilter] = useState<string | null>(null)
  const changes = entries.filter((entry) => entry.status !== 'unchanged')
  if (!changes.length)
    return (
      <Text p="5" fontSize="sm" color="fg.muted">
        {t('no_diff')}
      </Text>
    )
  return (
    <Box minW="0">
      <Flex gap="1.5" px="3" py="2" overflowX="auto">
        <Button
          size="xs"
          variant={!filter ? 'subtle' : 'ghost'}
          colorPalette="teal"
          rounded="full"
          onClick={() => setFilter(null)}
          aria-pressed={!filter}
        >
          {t('all', { count: changes.length })}
        </Button>
        {changes.map((entry) => (
          <Button
            key={entry.key}
            size="xs"
            colorPalette={statuses[entry.status][1]}
            rounded="full"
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
      {changes.map((entry) => (
        <Box key={entry.key} hidden={!!filter && filter !== entry.key}>
          <FileDiff entry={entry} />
        </Box>
      ))}
    </Box>
  )
}

const ROW_BATCH = 300
function FileDiff({ entry }: { entry: FileDiffEntry }) {
  const t = useTranslations('code-preview.revisions')
  const [rowLimit, setRowLimit] = useState(ROW_BATCH)
  const [open, setOpen] = useState(true)
  const [letter, color] = statuses[entry.status]
  const { added, removed, rows } = entry.diff
  const label =
    (entry.status === 'renamed' ? entry.oldFilename + ' → ' : '') +
    filename(entry)
  return (
    <Box borderTopWidth="1px">
      <Button
        variant="ghost"
        rounded="none"
        w="full"
        size="sm"
        fontFamily="mono"
        fontSize="xs"
        bg="bg.subtle"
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
        <Text as="span" color="green.fg">
          +{added}
        </Text>
        <Text as="span" color="red.fg">
          −{removed}
        </Text>
      </Button>
      {open && (
        <Box maxH="32rem" overflow="auto">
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
          ) : (
            <chakra.table
              w="full"
              fontFamily="mono"
              fontSize="13px"
              lineHeight="1.65"
              aria-label={label}
            >
              <tbody>
                {rows.slice(0, rowLimit).map((row, i) => (
                  <chakra.tr
                    key={i}
                    bg={
                      row.type === 'add'
                        ? 'green.subtle'
                        : row.type === 'del'
                          ? 'red.subtle'
                          : undefined
                    }
                  >
                    {[row.oldLine, row.newLine].map((number, j) => (
                      <chakra.td
                        key={j}
                        w="10"
                        px="2"
                        textAlign="right"
                        userSelect="none"
                        color="fg.subtle"
                        fontSize="xs"
                        borderRightWidth="1px"
                      >
                        {number}
                      </chakra.td>
                    ))}
                    <chakra.td w="6" textAlign="center" userSelect="none">
                      {row.type === 'add'
                        ? '+'
                        : row.type === 'del'
                          ? '-'
                          : ' '}
                    </chakra.td>
                    <chakra.td whiteSpace="pre" pe="3">
                      {row.text}
                    </chakra.td>
                  </chakra.tr>
                ))}
              </tbody>
            </chakra.table>
          )}
          {rows.length > rowLimit && (
            <Button
              size="xs"
              variant="ghost"
              w="full"
              colorPalette="teal"
              onClick={() => setRowLimit((n) => n + ROW_BATCH)}
            >
              {t('more', {
                count: Math.min(rows.length - rowLimit, ROW_BATCH)
              })}
            </Button>
          )}
        </Box>
      )}
    </Box>
  )
}
