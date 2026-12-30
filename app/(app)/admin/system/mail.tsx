'use client'
import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { EmailVerification } from '@/components/email-verification'
import { Link } from '@/libs/navigation'
import {
  Badge,
  Button,
  Flex,
  Heading,
  Input,
  Stack,
  Text
} from '@chakra-ui/react'
import {
  saveMailSettingsAction,
  sendTestMailAction
} from '@/actions/admin/operations'
import type { getMailSettings } from '@/libs/dal/admin/tasks'
import { OperationDialog, type Outcome } from '../_components/operation-dialog'

type Props = NonNullable<Awaited<ReturnType<typeof getMailSettings>>> & {
  editable: boolean
}

export function MailPanel(props: Props) {
  const { editable, verified, ready, provider, version } = props
  const t = useTranslations('admin.ops')
  const edit = useTranslations('admin.edit')
  const [enabled, toggle] = useState(props.enabled)
  const [verification, setVerification] = useState(props.verification)
  const strict = verification === 'required_write'
  const activating = strict && props.verification !== 'required_write'
  const [tested, setTested] = useState(false)
  const canSend = ready && enabled && props.enabled
  const policyDisabled = !editable || !enabled || !ready
  const [confirmed, setConfirmed] = useState(false)
  const initialGrace = props.graceUntil?.slice(0, 16) ?? ''
  const [grace, setGrace] = useState(initialGrace)
  const [reset, setReset] = useState(props.passwordReset)
  const [limit, setLimit] = useState(String(props.resetPerAddressHour))
  const [open, setOpen] = useState(false)
  const [busy, start] = useTransition()
  const [report, setReport] = useState('')
  const changed =
    verification !== props.verification ||
    (strict && grace !== initialGrace) ||
    enabled !== props.enabled ||
    reset !== props.passwordReset ||
    +limit !== props.resetPerAddressHour
  async function execute(reason: string, requestId: string): Promise<Outcome> {
    const result = await saveMailSettingsAction({
      reason,
      requestId,
      expectedVersion: version,
      enabled,
      verification,
      inboxConfirmed: activating && confirmed,
      graceUntil:
        strict && grace
          ? grace === initialGrace
            ? props.graceUntil
            : new Date(grace + 'Z').toISOString()
          : null,
      passwordReset: reset,
      resetPerAddressHour: +limit
    })
    if (result?.serverError)
      return {
        error: result.serverError.message,
        verify: result.serverError.code === 'UNAUTHORIZED'
      }
    if (!result?.data) return { error: edit('invalid') }
    return result.data.pending
      ? { message: edit('pending'), warning: true }
      : {}
  }
  function test() {
    setTested(false)
    setConfirmed(false)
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
        setTested(code === 'ACCEPTED')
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
        <Badge colorPalette={ready ? 'teal' : 'gray'}>
          {props.forcedOff
            ? t('mailOff')
            : ready
              ? t('providers.' + provider) + ' · ' + t('ready')
              : t('unconfigured')}
        </Badge>
      </Flex>
      {!ready && (
        <Text color="fg.warning">
          {props.forcedOff ? t('mailPaused') : t('mailSetup')}
        </Text>
      )}
      {ready && !props.enabled && (
        <Text color="fg.muted">{t('mailEnableFirst')}</Text>
      )}
      {canSend && !verified && (
        <Flex
          gap="3"
          align="center"
          wrap="wrap"
          bg="bg.subtle"
          rounded="lg"
          p="4"
        >
          <Text flex="1" minW="40" overflowWrap="anywhere">
            {t('mailUnverified', { email: props.email })}
          </Text>
          <Button asChild size="sm" variant="ghost">
            <Link href="/dashboard/settings">{t('personalSettings')}</Link>
          </Button>
          <EmailVerification email={props.email} label={t('verifyAdmin')} />
        </Flex>
      )}
      <Flex as="label" gap="2" align="center">
        <input
          type="checkbox"
          checked={enabled}
          disabled={!editable || (!enabled && !ready)}
          onChange={(e) => {
            toggle(e.target.checked)
            if (!e.target.checked && strict) setVerification('off')
          }}
        />
        {t('mailEnabled')}
      </Flex>
      <Flex as="label" gap="2" align="center">
        <input
          type="checkbox"
          checked={reset}
          disabled={policyDisabled}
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
          disabled={policyDisabled || !reset}
        />
      </Flex>
      <Flex as="label" gap="3" align="center" wrap="wrap">
        {t('verification')}
        <select
          value={verification}
          disabled={policyDisabled}
          onChange={(e) =>
            setVerification(e.target.value as Props['verification'])
          }
        >
          <option value="off">{t('verificationOff')}</option>
          <option value="optional">{t('verificationOptional')}</option>
          <option value="required_write" disabled={!canSend}>
            {t('verificationRequired')}
          </option>
        </select>
      </Flex>
      {strict && (
        <>
          {activating && (
            <Stack gap="2" p="3" rounded="lg" bg="bg.subtle">
              <Text>
                {verified ? '✓' : '1.'} {t('verifyStep')}
              </Text>
              <Text>
                {tested ? '✓' : '2.'} {t('testStep')}
              </Text>
            </Stack>
          )}
          <Flex as="label" gap="3" align="center" wrap="wrap">
            {t('graceUntil')}
            <Input
              type="datetime-local"
              max="9999-12-31T23:59"
              size="sm"
              width="auto"
              disabled={policyDisabled}
              value={grace}
              onChange={(e) => setGrace(e.target.value)}
            />
          </Flex>
          <Text color="fg.muted">{t('verificationNotice')}</Text>
          {activating && (
            <Flex as="label" gap="2" align="center">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={policyDisabled || !verified || !tested}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              {t('inboxConfirmed')}
            </Flex>
          )}
        </>
      )}
      {editable && (
        <Flex gap="2" wrap="wrap">
          <Button
            size="sm"
            colorPalette="teal"
            onClick={() => setOpen(true)}
            disabled={
              busy ||
              !changed ||
              (activating && (!verified || !tested || !confirmed)) ||
              (enabled && !ready) ||
              (strict &&
                (!enabled ||
                  (grace !== '' &&
                    !Number.isFinite(Date.parse(grace + 'Z'))))) ||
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
            disabled={!canSend || !verified || (changed && !activating) || busy}
          >
            {t('mailTest')}
          </Button>
        </Flex>
      )}
      {editable && canSend && verified && changed && !activating && (
        <Text color="fg.muted">{t('mailSaveFirst')}</Text>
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
