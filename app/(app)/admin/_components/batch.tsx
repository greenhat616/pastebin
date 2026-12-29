'use client'
import { batchPastesAction } from '@/actions/admin/operations'
import type { Target } from '@/libs/services/admin/batch'
import { Box, Button, Flex, Text } from '@chakra-ui/react'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { OperationDialog, type Outcome } from './operation-dialog'

type Selection = Target & { operation: 'remove' | 'restore' }
const BatchContext = createContext<{
  items: Selection[]
  toggle: (row: Selection) => void
} | null>(null)

export function SelectPaste({ row }: { row: Selection }) {
  const t = useTranslations('admin.ops')
  const state = useContext(BatchContext)
  if (!state) return null
  const checked = state.items.some((item) => item.id === row.id)
  const disabled =
    !checked &&
    (state.items.length >= 50 ||
      state.items.some((item) => item.operation !== row.operation))
  return (
    <input
      type="checkbox"
      className="size-4 shrink-0 cursor-pointer accent-teal-600 disabled:cursor-not-allowed"
      aria-label={t('select', { id: row.id })}
      disabled={disabled}
      checked={checked}
      onChange={() => state.toggle(row)}
    />
  )
}

export function BatchScope({
  enabled,
  children
}: {
  enabled: boolean
  children: ReactNode
}) {
  const [items, setItems] = useState<Selection[]>([])
  const [open, setOpen] = useState(false)
  const t = useTranslations('admin.ops')
  const edit = useTranslations('admin.edit')
  if (!enabled) return children
  const operation = items[0]?.operation
  function toggle(row: Selection) {
    setItems((old) =>
      old.some((r) => r.id === row.id)
        ? old.filter((r) => r.id !== row.id)
        : [...old, row]
    )
  }
  async function execute(reason: string, requestId: string): Promise<Outcome> {
    const result = await batchPastesAction({
      operation,
      reason,
      requestId,
      items: items.map(({ id, expectedVersion, expectedUpdatedAt }) => ({
        id,
        expectedVersion,
        expectedUpdatedAt
      }))
    })
    if (result?.serverError)
      return {
        error: result.serverError.message,
        verify: ['UNAUTHORIZED', 'STEP_UP_REQUIRED'].includes(
          result.serverError.code
        )
      }
    if (!result?.data) return { error: edit('invalid') }
    const { ids, conflicts, pending } = result.data
    if (conflicts.length) return { conflicts }
    setItems([])
    return {
      message: pending
        ? edit('pending')
        : t('confirmed', { count: ids.length }),
      warning: pending
    }
  }
  return (
    <BatchContext.Provider value={{ items, toggle }}>
      <Box>
        <Flex
          wrap="wrap"
          align="center"
          gap="3"
          bg={items.length ? 'teal.subtle' : 'bg.subtle'}
          rounded="lg"
          px="4"
          py="3"
          mb="3"
        >
          <Text color="teal.fg" fontWeight="semibold" fontSize="sm">
            {t('chosen', { count: items.length })}
          </Text>
          <Text fontSize="xs" color="fg.muted" flex="1" minW="40">
            {t('limit')}
          </Text>
          {operation && (
            <Flex gap="2">
              <Button size="sm" variant="ghost" onClick={() => setItems([])}>
                {t('clear')}
              </Button>
              <Button
                size="sm"
                colorPalette={operation === 'remove' ? 'red' : 'teal'}
                onClick={() => setOpen(true)}
              >
                {t(operation)}
              </Button>
            </Flex>
          )}
        </Flex>
        {children}
      </Box>
      {open && operation && (
        <OperationDialog
          operation={operation}
          ids={items.map((i) => i.id)}
          close={() => setOpen(false)}
          execute={execute}
        />
      )}
    </BatchContext.Provider>
  )
}
