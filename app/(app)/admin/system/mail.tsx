'use client'
import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { Button, Flex, Heading, Input, Stack, Text } from '@chakra-ui/react'
import {
  saveMailSettingsAction,
  sendTestMailAction
} from '@/actions/admin/operations'
import type { getSystemStatus } from '@/libs/dal/admin/tasks'
import { OperationDialog, type Outcome } from '../_components/operation-dialog'

type Props = NonNullable<
  Awaited<ReturnType<typeof getSystemStatus>>['mail']
> & { editable: boolean }

export function MailPanel(props: Props) {
  const { editable, verified, ready, provider, version } = props
  const t = useTranslations('admin.ops')
  const edit = useTranslations('admin.edit')
  const [enabled, toggle] = useState(props.enabled)
  const [reset, setReset] = useState(props.passwordReset)
  const [limit, setLimit] = useState(String(props.resetPerAddressHour))
  const [open, setOpen] = useState(false)
  const [busy, start] = useTransition()
  const [report, setReport] = useState('')
  const changed =
    enabled !== props.enabled ||
    reset !== props.passwordReset ||
    +limit !== props.resetPerAddressHour
  async function execute(reason: string, requestId: string): Promise<Outcome> {
    const result = await saveMailSettingsAction({
      reason,
      requestId,
      expectedVersion: version,
      enabled,
      passwordReset: reset,
      resetPerAddressHour: +limit
    })
    if (result?.serverError)
      return {
        error: result.serverError.message,
        verify: ['STEP_UP_REQUIRED', 'UNAUTHORIZED'].includes(
          result.serverError.code
        )
      }
    if (!result?.data) return { error: edit('invalid') }
    return result.data.pending
      ? { message: edit('pending'), warning: true }
      : {}
  }
  function test() {
    start(async () => {
      try {
        const result = await sendTestMailAction({
          requestId: crypto.randomUUID()
        })
        if (!result?.data) {
          setReport(result?.serverError?.message ?? edit('failed'))
          return
        }
        const { code, elapsedMs, requestId } = result.data
        setReport(
          [
            code === 'ACCEPTED'
              ? t('mailAccepted')
              : t('mailFailed') + ' · ' + code,
            elapsedMs + ' ms',
            requestId
          ].join(' · ')
        )
      } catch {
        setReport(edit('failed'))
      }
    })
  }
  return (
    <Stack
      gap="4"
      p="5"
      bg="bg.panel"
      borderWidth="1px"
      rounded="xl"
      fontSize="sm"
    >
      <Flex gap="3" align="center" justify="space-between" wrap="wrap">
        <Heading as="h2" size="md">
          {t('mail')}
        </Heading>
        <Text color="fg.muted">
          {props.forcedOff ? t('mailOff') : ready ? provider : t('mailSetup')}
        </Text>
      </Flex>
      <Flex as="label" gap="2" align="center">
        <input
          type="checkbox"
          checked={enabled}
          disabled={!editable || (!enabled && !ready)}
          onChange={(e) => toggle(e.target.checked)}
        />
        {t('mailEnabled')}
      </Flex>
      <Flex as="label" gap="2" align="center">
        <input
          type="checkbox"
          checked={reset}
          disabled={!editable || !enabled || !ready}
          onChange={(e) => setReset(e.target.checked)}
        />
        {t('mailReset')}
      </Flex>
      <Flex as="label" align="center" gap="3" wrap="wrap">
        {t('mailLimit')}
        <Input
          type="number"
          w="20"
          size="sm"
          min={1}
          max={20}
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
          disabled={!editable || !enabled || !ready || !reset}
        />
      </Flex>
      {editable && (
        <Flex gap="2" wrap="wrap">
          <Button
            size="sm"
            colorPalette="teal"
            onClick={() => setOpen(true)}
            disabled={
              busy ||
              !changed ||
              (enabled && !ready) ||
              !Number.isInteger(+limit) ||
              +limit < 1 ||
              +limit > 20
            }
          >
            {t('saveMail')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            loading={busy}
            onClick={test}
            disabled={!enabled || !ready || !verified || changed || busy}
          >
            {t('mailTest')}
          </Button>
        </Flex>
      )}
      {editable && !verified && enabled && ready && (
        <Text color="fg.muted">{t('mailUnverified')}</Text>
      )}
      {report && (
        <Text role="status" overflowWrap="anywhere">
          {report}
        </Text>
      )}
      {open && (
        <OperationDialog
          operation="saveMail"
          close={() => setOpen(false)}
          execute={execute}
        />
      )}
    </Stack>
  )
}
