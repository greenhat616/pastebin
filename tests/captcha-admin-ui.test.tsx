// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, it, expect, vi } from 'vitest'
import { Provider } from '@/components/ui/provider'
import { CaptchaPanel } from '@/app/(app)/admin/system/captcha'
import { captchaAction, captchaSchema } from '@/libs/settings/schema'
import en from '@/messages/en.json'

const { save } = vi.hoisted(() => ({ save: vi.fn() }))
vi.mock('@/actions/admin/operations', () => ({
  saveCaptchaSettingsAction: save
}))
vi.mock('@/app/(app)/admin/_components/operation-dialog', () => ({
  OperationDialog: () => null
}))
afterEach(cleanup)

function panel(ready: boolean) {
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
          forced={[]}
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
  expect(
    screen.getByRole('button', { name: en.admin.ops.captchaPreset })
  ).toBeDisabled()
  expect(document.querySelector('script[src*="cloudflare.com"]')).toBeNull()
})
