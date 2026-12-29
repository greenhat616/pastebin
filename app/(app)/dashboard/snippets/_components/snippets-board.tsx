'use client'

import { searchExtraFilenamesAction } from '@/actions/paste'
import { MAX_FILENAME_LENGTH } from '@/libs/validation/paste'
import { PasteType } from '@/enums/paste'
import type { UserVisibleSnippetDTO } from '@/libs/dal/paste'
import { MOTION_SPRING } from '@/libs/motion'
import { classNames } from '@/utils/helper'
import { Box, Flex, Input, Text } from '@chakra-ui/react'
import { m } from 'motion/react'
import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { HiOutlineInbox, HiOutlineMagnifyingGlass } from 'react-icons/hi2'
import Snippet from './snippet'

type FilterKind = 'all' | 'quick' | 'gist'

type Props = {
  initialSnippets: UserVisibleSnippetDTO[]
  locale: string
  timeZone: string
}

export default function SnippetsBoard({
  initialSnippets,
  locale,
  timeZone
}: Props) {
  const t = useTranslations('dashboard.snippets')
  const [upgradedIds, setUpgradedIds] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  const [deletedIds, setDeletedIds] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  const [filter, setFilter] = useState<FilterKind>('all')
  const [query, setQuery] = useState('')

  const snippets = useMemo(() => {
    return initialSnippets
      .filter((item) => !deletedIds.has(item.id))
      .map((item) =>
        upgradedIds.has(item.id)
          ? {
              ...item,
              type: PasteType.Gist,
              currentVersion: Math.max(item.currentVersion ?? 1, 1)
            }
          : item
      )
  }, [deletedIds, initialSnippets, upgradedIds])

  const counts = useMemo(() => {
    let quick = 0
    let gist = 0
    for (const s of snippets) {
      if ((s.type as PasteType) === PasteType.Gist) gist++
      else quick++
    }
    return { all: snippets.length, quick, gist }
  }, [snippets])

  const q = query.trim().toLowerCase()
  const [extra, setExtra] = useState<{ query: string; ids: Set<string> }>()
  const hasOverflow =
    filter !== 'quick' && snippets.some((item) => item.fileCount > 3)
  useEffect(() => {
    if (!hasOverflow || !q || q.length > MAX_FILENAME_LENGTH) return
    let active = true
    const timer = setTimeout(async () => {
      try {
        const result = await searchExtraFilenamesAction({ query: q })
        if (active && result?.data)
          setExtra({ query: q, ids: new Set(result.data) })
      } catch {
        // Keep the local metadata search available offline.
      }
    }, 250)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [hasOverflow, q])
  const filteredSnippets = useMemo(() => {
    return snippets.filter((item) => {
      const isGist = (item.type as PasteType) === PasteType.Gist
      if (filter === 'gist' && !isGist) return false
      if (filter === 'quick' && isGist) return false
      if (!q) return true

      return (
        item.id.toLowerCase().includes(q) ||
        (item.title ?? '').toLowerCase().includes(q) ||
        (item.description ?? '').toLowerCase().includes(q) ||
        (extra?.query === q && extra.ids.has(item.id)) ||
        item.filenames.some((name) => name.toLowerCase().includes(q)) ||
        (item.excerpt ?? '').toLowerCase().includes(q)
      )
    })
  }, [filter, q, snippets, extra])

  const handleUpgraded = useCallback((id: string) => {
    setUpgradedIds((prev) => {
      const next = new Set(prev)
      next.add(id)
      return next
    })
  }, [])

  const handleDeleted = useCallback((id: string) => {
    setDeletedIds((prev) => {
      const next = new Set(prev)
      next.add(id)
      return next
    })
  }, [])

  if (snippets.length === 0) {
    return (
      <div className="rounded-xl mt-10">
        <div className="flex items-center h-[150px] justify-center">
          <HiOutlineInbox size={50} className="text-muted-foreground/40" />
        </div>
        <h2 className="text-center text-sm text-muted-foreground">
          {t('empty')}
        </h2>
      </div>
    )
  }

  const filterTabs: Array<{ id: FilterKind; label: string; count: number }> = [
    { id: 'all', label: t('filters.all'), count: counts.all },
    { id: 'quick', label: t('filters.quick'), count: counts.quick },
    { id: 'gist', label: t('filters.gist'), count: counts.gist }
  ]

  return (
    <Box>
      {/* Filter Pills + Search Toolbar */}
      <Flex
        align={{ base: 'stretch', sm: 'center' }}
        justify="space-between"
        direction={{ base: 'column', sm: 'row' }}
        gap="3"
        mb="6"
      >
        <Flex
          role="group"
          aria-label="Snippet filter"
          display="inline-flex"
          align="center"
          gap="1"
          p="1"
          rounded="lg"
          bg="bg.subtle"
          borderWidth="1px"
          borderColor="border"
          alignSelf={{ base: 'flex-start', sm: 'auto' }}
        >
          {filterTabs.map((tab) => {
            const active = filter === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                data-testid={`snippets-filter-${tab.id}`}
                onClick={() => setFilter(tab.id)}
                className={classNames(
                  'relative inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors',
                  active
                    ? 'text-teal-600 dark:text-teal-300 font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {active && (
                  <m.span
                    layoutId="snippets-filter-pill"
                    aria-hidden="true"
                    transition={MOTION_SPRING}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: 'var(--chakra-radii-md)',
                      backgroundColor: 'var(--chakra-colors-teal-subtle)',
                      border: '1px solid var(--chakra-colors-teal-muted)',
                      pointerEvents: 'none'
                    }}
                  />
                )}
                <span className="relative z-[1] inline-flex items-center gap-1">
                  <span>{tab.label}</span>
                  <span className="font-mono text-[11px] opacity-80">
                    ({tab.count})
                  </span>
                </span>
              </button>
            )
          })}
        </Flex>

        <Box position="relative" w={{ base: 'full', sm: '280px' }}>
          <HiOutlineMagnifyingGlass
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            size="sm"
            h="9"
            pl="9"
            bg="bg.canvas"
            borderColor="border"
            rounded="lg"
            _hover={{ borderColor: 'border.emphasized' }}
            _focusVisible={{
              borderColor: 'teal.solid',
              boxShadow: '0 0 0 1px var(--chakra-colors-teal-solid)'
            }}
            placeholder={t('search_placeholder')}
            aria-label={t('search_placeholder')}
            data-testid="snippets-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </Box>
      </Flex>

      {/* Native 2-column Chakra UI v3 Card Grid */}
      {filteredSnippets.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
          {filteredSnippets.map((snippet, index) => (
            <Snippet
              key={snippet.id}
              snippet={snippet}
              timeZone={timeZone}
              locale={locale}
              index={index}
              onUpgraded={handleUpgraded}
              onDeleted={handleDeleted}
            />
          ))}
        </div>
      ) : (
        <Flex
          direction="column"
          align="center"
          justify="center"
          py="12"
          rounded="xl"
          borderWidth="1px"
          borderStyle="dashed"
          borderColor="border"
          color="fg.muted"
        >
          <Text fontSize="sm">{t('no_matches')}</Text>
        </Flex>
      )}
    </Box>
  )
}
