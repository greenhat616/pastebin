'use client'
import { useState, useTransition } from 'react'
import { Badge, Button, Flex, Heading, Stack, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { CaptchaWidget } from '@/components/captcha/CaptchaWidget'
import type { Challenge, Proof } from '@/libs/captcha/types'
import {
  startCaptchaTestAction,
  finishCaptchaTestAction,
  saveCaptchaSettingsAction
} from '@/actions/admin/operations'
import type { getCaptchaSettings } from '@/libs/dal/admin/tasks'
import { captchaAction, contentAction } from '@/libs/settings/schema'
import { OperationDialog, type Outcome } from '../_components/operation-dialog'

type Props = NonNullable<Awaited<ReturnType<typeof getCaptchaSettings>>> & {
  editable: boolean
}
const groups = [
  {
    key: 'accountActions',
    actions: captchaAction.options.filter(
      (action) => !contentAction.safeParse(action).success
    ),
    exemptions: false
  },
  { key: 'contentActions', actions: contentAction.options, exemptions: true }
]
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
  const [passed, setPassed] = useState(false)
  const count = Object.values(policy.actions).filter(Boolean).length
  const loginBlocked =
    policy.actions.login_password && !value.actions.login_password && !passed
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
        verify: result.serverError.code === 'UNAUTHORIZED'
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
    setPassed(false)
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
        setPassed(code === 'PASSED')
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
        <Badge colorPalette={ready ? 'teal' : 'gray'}>
          {ready
            ? t('captchaReady', { count, total: captchaAction.options.length })
            : t('unconfigured')}
        </Badge>
      </Flex>
      {!ready && <Text color="fg.warning">{t('captchaSetup')}</Text>}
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

      {editable && (
        <Flex align="center" gap="3" wrap="wrap">
          {loginBlocked && ready && (
            <Text role="status" color="fg.warning">
              {t('loginTestFirst')}
            </Text>
          )}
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
      {groups.map(({ key, actions, exemptions }) => (
        <Stack key={key} gap="2">
          <Flex align="center" gap="2" wrap="wrap">
            <Heading as="h3" size="sm">
              {t(key)}
            </Heading>
            <Text fontSize="xs" color="fg.muted">
              {t(exemptions ? 'exemptCount' : 'sceneCount', {
                count: actions.length
              })}
            </Text>
          </Flex>
          <div className="overflow-x-auto">
            <table aria-label={t(key)} className="w-full text-center">
              <thead>
                <tr>
                  <th className="text-left">{t('captchaScene')}</th>
                  {(exemptions
                    ? ['required', 'exemptVerified', 'exemptAdmin']
                    : ['required']
                  ).map((k) => (
                    <th className="px-2 font-medium" key={k}>
                      {t(k)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {actions.map((action) => {
                  const content = contentAction.safeParse(action)
                  const required = policy.actions[action]
                  const locked = forced.includes(action)
                  const label = t('scenes.' + action)
                  return (
                    <tr key={action} className="border-t border-border">
                      <th scope="row" className="py-2 text-left font-normal">
                        {label}
                        {locked && (
                          <Badge ml="2" size="sm">
                            {t('locked')}
                          </Badge>
                        )}
                      </th>
                      <td>
                        <input
                          aria-label={label + ' · ' + t('required')}
                          type="checkbox"
                          checked={required}
                          disabled={
                            !editable || locked || (!ready && !required)
                          }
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
                      {exemptions &&
                        (['exemptVerified', 'exemptAdmin'] as const).map(
                          (key) => (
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
                                        : policy[key].filter(
                                            (a) => a !== action
                                          )
                                    })
                                  }
                                />
                              ) : (
                                '—'
                              )}
                            </td>
                          )
                        )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Stack>
      ))}
      {editable && (
        <Flex>
          <Button
            size="sm"
            colorPalette="teal"
            onClick={() => setOpen(true)}
            disabled={
              !changed ||
              busy ||
              !!test ||
              loginBlocked ||
              (!ready && count > 0)
            }
          >
            {t('saveCaptcha')}
          </Button>
        </Flex>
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
