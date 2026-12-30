// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { createTranslator, NextIntlClientProvider } from 'next-intl'
import { Provider } from '@/components/ui/provider'
import { captchaAction } from '@/libs/settings/schema'
import en from '@/messages/en.json'
import Status from '@/app/(app)/admin/system/page'
import Mail from '@/app/(app)/admin/system/mail/page'
import Display from '@/app/(app)/admin/system/display/page'
import Captcha from '@/app/(app)/admin/system/captcha/page'
import { SystemPage } from '@/app/(app)/admin/system/system-page'
import { AdminNavigation } from '@/app/(app)/admin/_components/navigation'

const mocks = vi.hoisted(() => ({
  user: { email: 'admin@example.test', emailVerified: false },
  read: vi.fn(),
  refresh: vi.fn(),
  send: vi.fn(),
  guard: vi.fn()
}))
vi.mock('@/libs/dal/admin/console', () => ({ writesEnabled: () => true }))
vi.mock('@/libs/dal/admin/tasks', () => ({
  getSystemStatus: () => mocks.read('status'),
  getMailSettings: () => mocks.read('mail'),
  getDisplaySettings: () => mocks.read('display'),
  getCaptchaSettings: () => mocks.read('captcha')
}))
vi.mock('@/libs/hitokoto', () => ({ resolveHitokotoApiUrl: () => true }))
vi.mock('@/libs/metadata', () => ({ adminMetadata: vi.fn() }))
vi.mock('@/app/(app)/admin/_components/guard', () => ({
  guardAdminPage: mocks.guard
}))
vi.mock('@/libs/auth/client', () => ({
  authClient: { sendVerificationEmail: mocks.send }
}))
vi.mock('@/actions/auth-captcha', () => ({
  authChallengeAction: async () => ({ data: { required: false } })
}))
vi.mock('@/actions/admin/operations', () => ({
  sendTestMailAction: async () => ({
    data: { code: 'ACCEPTED', elapsedMs: 1, requestId: 'test' }
  })
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  usePathname: () => '/admin/system/mail'
}))
vi.mock('next-intl/server', () => ({
  getMessages: async () => en,
  getLocale: async () => 'en',
  getTranslations: async (namespace: 'admin' | 'admin.ops') =>
    createTranslator({ namespace, messages: en, locale: 'en' })
}))
vi.mock('@/components/server-provider', () => ({
  IntlClientProvider: NextIntlClientProvider
}))
vi.mock('@/app/(app)/admin/_components/ui', () => ({
  panel: {},
  Page: ({ children }: { children: React.ReactNode }) => children,
  presentation: async () => ({
    t: createTranslator({ locale: 'en', messages: en, namespace: 'admin' }),
    status: (key: string) => key
  })
}))

const t = en.admin.ops
beforeEach(() => {
  vi.clearAllMocks()
  mocks.user.emailVerified = false
  mocks.read.mockImplementation(
    async (key: string) =>
      ({
        status: {
          healthy: true,
          oauth: [],
          comments: 'builtin',
          requests: [],
          mail: { ready: true }
        },
        mail: {
          version: 1,
          enabled: true,
          verification: 'off',
          passwordReset: true,
          resetPerAddressHour: 5,
          ready: true,
          provider: 'resend',
          email: mocks.user.email,
          verified: mocks.user.emailVerified
        },
        display: {
          version: 1,
          value: { blogUrl: null, hitokotoEnabled: false }
        },
        captcha: {
          version: 1,
          forced: [],
          ready: false,
          value: {
            actions: Object.fromEntries(
              captchaAction.options.map((action) => [action, false])
            ),
            exemptAdmin: [],
            exemptVerified: []
          }
        }
      })[key]
  )
})

async function show(route: typeof Status) {
  const page = await route()
  const body = await SystemPage(page.props)
  render(
    <Provider defaultTheme="light" enableSystem={false}>
      {body}
    </Provider>
  )
}

it.each([
  ['status', Status, t.title],
  ['display', Display, t.display],
  ['mail', Mail, t.mail],
  ['captcha', Captcha, t.captcha]
] as const)(
  'renders only the %s panel and queries its data',
  async (key, route, title) => {
    await show(route)
    expect(mocks.guard).toHaveBeenCalledOnce()
    const nav = within(screen.getByRole('navigation'))
    expect(nav.getAllByRole('link')).toHaveLength(4)
    expect(nav.getByRole('link', { current: 'page' })).toHaveAttribute(
      'href',
      '/admin/system' + (key === 'status' ? '' : '/' + key)
    )
    expect(screen.getByRole('heading', { name: title })).toBeVisible()
    expect(mocks.read.mock.calls).toEqual([[key]])
    if (key === 'status') {
      expect(screen.queryByLabelText(t.request)).toBeNull()
      fireEvent.click(screen.getByText(t.retryManual))
      expect(screen.getByLabelText(t.request)).toBeVisible()
    }
  }
)
it('keeps System selected in the six-entry sidebar', () => {
  render(
    <Provider>
      <AdminNavigation labels={en.admin.nav} />
    </Provider>
  )
  expect(screen.getAllByRole('link')).toHaveLength(6)
  expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent(
    en.admin.nav.system
  )
})
it('verifies the signed-in admin with the public policy off and refreshes on return', async () => {
  mocks.send.mockResolvedValue({ error: null })
  await show(Mail)
  expect(
    screen.getByRole('link', { name: t.personalSettings })
  ).toHaveAttribute('href', '/dashboard/settings')
  expect(screen.getByRole('button', { name: t.mailTest })).toBeDisabled()
  const verify = screen.getByRole('button', { name: t.verifyAdmin })
  await waitFor(() => expect(verify).toBeEnabled())
  await act(async () => {
    fireEvent.click(verify)
  })
  expect(
    await screen.findByText(en.dashboard.settings.verifySent)
  ).toBeVisible()
  expect(mocks.send).toHaveBeenCalledWith(
    { email: mocks.user.email },
    { headers: {} }
  )
  fireEvent.focus(window)
  expect(mocks.refresh).toHaveBeenCalledOnce()
})
it('disables dependent controls when delivery is off and clears required verification', async () => {
  mocks.user.emailVerified = true
  await show(Mail)
  const select = screen.getByRole('combobox')
  fireEvent.change(select, { target: { value: 'required_write' } })
  fireEvent.click(screen.getByLabelText(t.mailEnabled))
  expect(select).toBeDisabled()
  expect(select).toHaveValue('off')
  expect(screen.getByLabelText(t.mailReset)).toBeDisabled()
  expect(screen.getByRole('spinbutton')).toBeDisabled()
  expect(screen.getByRole('button', { name: t.mailTest })).toBeDisabled()
})
it('allows the prerequisite send while staging a required policy', async () => {
  mocks.user.emailVerified = true
  await show(Mail)
  fireEvent.change(screen.getByRole('combobox'), {
    target: { value: 'required_write' }
  })
  const confirm = screen.getByLabelText(t.inboxConfirmed)
  expect(confirm).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: t.mailTest }))
  await waitFor(() => expect(confirm).toBeEnabled())
  fireEvent.click(confirm)
  expect(screen.getByRole('button', { name: t.saveMail })).toBeEnabled()
})
