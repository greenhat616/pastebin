// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  act
} from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { it, expect, vi, afterEach } from 'vitest'
import { Provider } from '@/components/ui/provider'
import { TwiceConfirmation } from '@/components/confirmation'
import { proofHeaders } from '@/libs/captcha/proof'
import en from '@/messages/en.json'
const { issue, login, passkey } = vi.hoisted(() => ({
  issue: vi.fn(),
  login: vi.fn(),
  passkey: vi.fn()
}))
vi.mock('@/actions/auth-captcha', () => ({ authChallengeAction: issue }))
vi.mock('@/libs/auth/client', () => ({
  authClient: { signIn: { email: login, passkey } }
}))
vi.mock('@/components/ui/toaster', () => ({
  toaster: { create: vi.fn(), error: vi.fn() }
}))
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})
function mount() {
  const success = vi.fn()
  const focus = vi.fn()
  render(
    <Provider defaultTheme="dark" enableSystem={false}>
      <NextIntlClientProvider locale="en" messages={en}>
        <TwiceConfirmation
          onSuccess={success}
          userEmail="member@example.org"
          onChallengeActive={focus}
        />
      </NextIntlClientProvider>
    </Provider>
  )
  return { success, focus }
}
it('keeps existing passkey sign-in independent of the password challenge', async () => {
  passkey.mockResolvedValue({ data: {} })
  const { success } = mount()
  fireEvent.click(
    screen.getByText(en.components.twice_confirmation.verify_with_passkey)
  )
  await waitFor(() => expect(success).toHaveBeenCalledOnce())
  expect(issue).not.toHaveBeenCalled()
})
it('unlocks iframe focus for a password step-up and forwards exactly one challenge', async () => {
  const id = crypto.randomUUID()
  const token = crypto.randomUUID()
  issue.mockResolvedValue({
    data: {
      required: true,
      action: 'login_password',
      provider: 'turnstile',
      id,
      expiresAt: Date.now() + 120000,
      siteKey: crypto.randomUUID()
    }
  })
  const widget = vi
    .fn<
      (
        el: HTMLElement,
        options: { callback: (value: string) => void }
      ) => string
    >()
    .mockReturnValue('widget')
  vi.stubGlobal('turnstile', { render: widget, remove: vi.fn() })
  login.mockResolvedValue({ data: {} })
  const { success, focus } = mount()
  fireEvent.click(
    screen.getByText(en.components.twice_confirmation.use_password_instead)
  )
  await waitFor(() => expect(widget).toHaveBeenCalledOnce())
  expect(issue).toHaveBeenCalledWith('login_password')
  expect(focus).toHaveBeenCalledWith(true)
  const input = screen.getByPlaceholderText(
    en.components.twice_confirmation.current_password
  )
  fireEvent.change(input, { target: { value: crypto.randomUUID() } })
  const button = screen.getByRole('button', {
    name: en.components.twice_confirmation.confirm
  })
  fireEvent.click(button)
  expect(login).not.toHaveBeenCalled()
  act(() => widget.mock.calls[0][1].callback(token))
  fireEvent.click(button)
  await waitFor(() => expect(success).toHaveBeenCalledOnce())
  expect(login).toHaveBeenCalledOnce()
  const expected = proofHeaders({ challengeId: id, token })
  expect(
    Object.entries(expected).every(
      ([key, value]) => login.mock.calls[0][1].headers[key] === value
    )
  ).toBe(true)
  cleanup()
  expect(focus).toHaveBeenLastCalledWith(false)
})
