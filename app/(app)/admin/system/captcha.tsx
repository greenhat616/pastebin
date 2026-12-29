'use client'
import { useState, useTransition } from 'react'
import { Button, Flex, Heading, Stack, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { CaptchaWidget } from '@/components/captcha/CaptchaWidget'
import type { Challenge, Proof } from '@/libs/captcha/types'
import {
  startCaptchaTestAction,
  finishCaptchaTestAction,
  saveCaptchaSettingsAction
} from '@/actions/admin/operations'
import type { getSystemStatus } from '@/libs/dal/admin/tasks'
import { captchaAction, contentAction } from '@/libs/settings/schema'
import { OperationDialog, type Outcome } from '../_components/operation-dialog'

type Props = NonNullable<
  Awaited<ReturnType<typeof getSystemStatus>>['captcha']
> & { editable: boolean }
type Test = { challenge: Challenge; requestId: string }
export function CaptchaPanel({
  value,
  version,
  ready,
  forced,
  editable
}: Props) {
  const t = useTranslations('admin.ops')
  const edit = useTranslations('admin.edit')
  const [policy, setPolicy] = useState(() => ({
    ...value,
    actions: {
      ...value.actions,
      ...Object.fromEntries(forced.map((a) => [a, true]))
    }
  }))
  const [open, setOpen] = useState(false)
  const [test, setTest] = useState<Test | null>(null)
  const [report, setReport] = useState('')
  const [busy, start] = useTransition()
  const changed = JSON.stringify(policy) !== JSON.stringify(value)
  async function execute(reason: string, requestId: string): Promise<Outcome> {
    const result = await saveCaptchaSettingsAction({
      reason,
      requestId,
      expectedVersion: version,
      value: policy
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
  function failed() {
    setTest(null)
    setReport(t('captchaFailed'))
  }
  function begin() {
    setReport('')
    start(async () => {
      try {
        const result = await startCaptchaTestAction({
          expectedVersion: version
        })
        if (result.data) setTest(result.data)
        else setReport(result.serverError?.message ?? edit('failed'))
      } catch {
        failed()
      }
    })
  }
  function finish(proof: Proof) {
    if (!test) return
    const { requestId } = test
    setTest(null)
    start(async () => {
      try {
        const result = await finishCaptchaTestAction({
          expectedVersion: version,
          proof,
          requestId
        })
        if (!result.data) {
          setReport(result.serverError?.message ?? edit('failed'))
          return
        }
        const { code, elapsedMs } = result.data
        setReport(
          [
            code === 'PASSED'
              ? t('captchaPassed')
              : t('captchaFailed') + ' · ' + code,
            elapsedMs + ' ms',
            requestId
          ].join(' · ')
        )
      } catch {
        failed()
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
      <Flex align="center" justify="space-between" gap="3" wrap="wrap">
        <Heading as="h2" size="md">
          {t('captcha')}
        </Heading>
        <Text color="fg.muted">
          {ready ? 'Turnstile' : t('captchaUnavailable')}
        </Text>
      </Flex>
      {editable && (
        <Flex align="center" gap="3" wrap="wrap">
          <Button
            size="sm"
            variant="outline"
            disabled={!ready || busy || !!test}
            onClick={() =>
              setPolicy({
                ...policy,
                actions: {
                  ...policy.actions,
                  signup_password: true,
                  signup_passkey: true,
                  reset_request: true,
                  snippet_guest: true
                }
              })
            }
          >
            {t('captchaPreset')}
          </Button>
          <Text color="fg.muted">{t('captchaPresetHint')}</Text>
        </Flex>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-center">
          <thead>
            <tr>
              <th className="text-left">{t('captchaScene')}</th>
              {(['required', 'exemptVerified', 'exemptAdmin'] as const).map(
                (k) => (
                  <th className="px-2 font-medium" key={k}>
                    {t(k)}
                  </th>
                )
              )}
            </tr>
          </thead>
          <tbody>
            {captchaAction.options.map((action) => {
              const content = contentAction.safeParse(action)
              const required = policy.actions[action]
              const locked = forced.includes(action)
              const label = t('scenes.' + action)
              return (
                <tr key={action} className="border-t border-border">
                  <th scope="row" className="py-2 text-left font-normal">
                    {label}
                  </th>
                  <td>
                    <input
                      aria-label={label + ' · ' + t('required')}
                      type="checkbox"
                      checked={required}
                      disabled={!editable || locked || (!ready && !required)}
                      onChange={(e) =>
                        setPolicy({
                          ...policy,
                          actions: {
                            ...policy.actions,
                            [action]: e.target.checked
                          }
                        })
                      }
                    />
                  </td>
                  {(['exemptVerified', 'exemptAdmin'] as const).map((key) => (
                    <td key={key}>
                      {content.success && !locked ? (
                        <input
                          aria-label={label + ' · ' + t(key)}
                          type="checkbox"
                          checked={policy[key].includes(content.data)}
                          disabled={!editable || !required || !ready}
                          onChange={(e) =>
                            setPolicy({
                              ...policy,
                              [key]: e.target.checked
                                ? [...policy[key], content.data]
                                : policy[key].filter((a) => a !== action)
                            })
                          }
                        />
                      ) : (
                        '—'
                      )}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {editable && (
        <Flex wrap="wrap" gap="2">
          <Button
            size="sm"
            colorPalette="teal"
            onClick={() => setOpen(true)}
            disabled={!changed || busy || !!test}
          >
            {t('saveCaptcha')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={begin}
            loading={busy}
            disabled={!ready || !!test || busy}
          >
            {t('captchaTest')}
          </Button>
          {test && (
            <Button size="sm" variant="ghost" onClick={() => setTest(null)}>
              {edit('cancel')}
            </Button>
          )}
        </Flex>
      )}
      <CaptchaWidget
        challenge={test?.challenge ?? null}
        onProof={finish}
        onInvalid={failed}
      />
      {report && (
        <Text role="status" overflowWrap="anywhere">
          {report}
        </Text>
      )}
      {open && (
        <OperationDialog
          operation="saveCaptcha"
          close={() => setOpen(false)}
          execute={execute}
        />
      )}
    </Stack>
  )
}
