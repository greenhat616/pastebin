// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor
} from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, it, expect, vi } from 'vitest'
import { Provider } from '@/components/ui/provider'
import { CaptchaPanel } from '@/app/(app)/admin/system/captcha'
import {
  captchaAction,
  captchaSchema,
  type CaptchaAction
} from '@/libs/settings/schema'
import en from '@/messages/en.json'

const { save } = vi.hoisted(() => ({ save: vi.fn() }))
vi.mock('@/actions/admin/operations', () => ({
  saveCaptchaSettingsAction: save,
  startCaptchaTestAction: async () => ({
    data: { challenge: { required: true }, requestId: 'test' }
  }),
  finishCaptchaTestAction: async () => ({
    data: { code: 'PASSED', elapsedMs: 5 }
  })
}))
vi.mock('@/components/captcha/CaptchaWidget', () => ({
  CaptchaWidget: ({
    challenge,
    onProof
  }: {
    challenge: unknown
    onProof: () => void
  }) => (challenge ? <button onClick={() => onProof()}>Solve</button> : null)
}))
vi.mock('@/app/(app)/admin/_components/operation-dialog', () => ({
  OperationDialog: () => null
}))
afterEach(cleanup)

function panel(ready: boolean, forced: CaptchaAction[] = []) {
  const value = captchaSchema.parse({
    actions: Object.fromEntries(
      captchaAction.options.map((action) => [action, false])
    ),
    exemptVerified: [],
    exemptAdmin: []
  })
  return render(
    <Provider defaultTheme="light" enableSystem={false}>
      <NextIntlClientProvider locale="en" messages={en}>
        <CaptchaPanel
          editable
          ready={ready}
          forced={forced}
          version={1}
          value={value}
        />
      </NextIntlClientProvider>
    </Provider>
  )
}

it('stages only the four recommended checks and waits for explicit save', () => {
  panel(true)
  const t = en.admin.ops
  const preset = screen.getByRole('button', { name: t.captchaPreset })
  const submit = screen.getByRole('button', { name: t.saveCaptcha })
  expect(submit).toBeDisabled()
  fireEvent.click(preset)
  expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(4)
  for (const key of [
    'signup_password',
    'signup_passkey',
    'reset_request',
    'snippet_guest'
  ] as const) {
    expect(
      screen.getByRole('checkbox', { name: t.scenes[key] + ' · ' + t.required })
    ).toBeChecked()
  }
  expect(submit).toBeEnabled()
  expect(save).not.toHaveBeenCalled()
})
it('does not offer activation without a configured provider', () => {
  panel(false)
  expect(screen.getByText(en.admin.ops.captchaSetup)).toBeVisible()
  expect(
    screen.getByRole('button', { name: en.admin.ops.captchaPreset })
  ).toBeDisabled()
  expect(document.querySelector('script[src*="cloudflare.com"]')).toBeNull()
})

it('groups all scenes and reserves exemptions for signed-in content', () => {
  panel(true, ['signup_password'])
  const t = en.admin.ops
  const account = within(screen.getByRole('table', { name: t.accountActions }))
  const content = within(screen.getByRole('table', { name: t.contentActions }))
  expect(account.getAllByRole('rowheader')).toHaveLength(7)
  expect(account.getAllByRole('columnheader')).toHaveLength(2)
  expect(content.getAllByRole('rowheader')).toHaveLength(6)
  expect(content.getAllByRole('columnheader')).toHaveLength(4)
  expect(account.getByText(t.locked)).toBeVisible()
  expect(account.getByRole('checkbox', { checked: true })).toBeDisabled()
})

it('requires a successful test before saving password sign-in checks', async () => {
  panel(true)
  const t = en.admin.ops
  const submit = screen.getByRole('button', { name: t.saveCaptcha })
  fireEvent.click(
    screen.getByLabelText(t.scenes.login_password + ' · ' + t.required)
  )
  expect(screen.getByText(t.loginTestFirst)).toBeVisible()
  expect(submit).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: t.captchaTest }))
  fireEvent.click(await screen.findByText('Solve'))
  await waitFor(() => expect(submit).toBeEnabled())
  expect(screen.queryByText(t.loginTestFirst)).toBeNull()
})
