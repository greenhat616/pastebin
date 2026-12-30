// @vitest-environment jsdom

import { Header } from '@/app/(app)/_components/layout/Header'
import AsideNav from '@/app/(app)/dashboard/_components/aside-nav'
import AppSettings from '@/app/(app)/dashboard/settings/_components/app-settings'
import Profiles from '@/app/(app)/dashboard/settings/_components/profiles'
import AuthContent from '@/app/(auth)/_components/layouts/content'
import { TwiceConfirmation } from '@/components/confirmation'
import { CreateNormalSnippet } from '@/components/form'
import { PageTransition } from '@/components/page-transition'
import { Provider } from '@/components/ui/provider'
import { dashboardConfig } from '@/config/dashboard'
import enMessages from '@/messages/en.json'
import zhMessages from '@/messages/zh-CN.json'
import { Grid } from '@chakra-ui/react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockPathname,
  mockRouterPush,
  mockRouterReplace,
  mockRouterRefresh,
  mockSignOut,
  mockRenderPastePreviewAction,
  mockSetLocaleAction
} = vi.hoisted(() => ({
  mockPathname: { value: '/dashboard/settings' },
  mockRouterPush: vi.fn(),
  mockRouterReplace: vi.fn(),
  mockRouterRefresh: vi.fn(),
  mockSignOut: vi.fn(async () => ({})),
  mockRenderPastePreviewAction: vi.fn(),
  mockSetLocaleAction: vi.fn(async (locale: string) => locale)
}))

vi.mock('@/actions/content-captcha', () => ({
  contentChallengeAction: async () => ({ data: { required: false } })
}))
vi.mock('@/actions/locale', () => ({
  setLocaleAction: mockSetLocaleAction
}))

vi.mock('@/actions/paste', () => ({
  submitPasteNormalAction: vi.fn(),
  createGistAction: vi.fn(),
  renderPastePreviewAction: mockRenderPastePreviewAction
}))

vi.mock('@/actions/user', () => ({
  modifyProfileAction: vi.fn(),
  modifyPasswordAction: vi.fn()
}))

vi.mock('@/actions/notifications', () => ({}))
vi.mock('@/libs/navigation', () => ({
  Link: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: React.ReactNode
    className?: string
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  usePathname: () => mockPathname.value,
  useRouter: () => ({
    push: mockRouterPush,
    replace: mockRouterReplace,
    refresh: mockRouterRefresh
  })
}))

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname.value,
  useRouter: () => ({
    push: mockRouterPush,
    replace: mockRouterReplace,
    refresh: mockRouterRefresh
  })
}))

vi.mock('@/actions/auth-captcha', () => ({
  authChallengeAction: async () => ({ data: { required: false } })
}))
vi.mock('@/libs/auth/client', () => ({
  authClient: {
    signOut: mockSignOut,
    signIn: {
      passkey: vi.fn(async () => ({ data: {} })),
      email: vi.fn(async () => ({ data: {} }))
    },
    linkSocial: vi.fn(async () => ({})),
    unlinkAccount: vi.fn(async () => ({})),
    passkey: {
      addPasskey: vi.fn(async () => ({})),
      updatePasskey: vi.fn(async () => ({})),
      deletePasskey: vi.fn(async () => ({}))
    }
  }
}))

function renderWithProviders(
  ui: React.ReactElement,
  locale: 'en' | 'zh-CN' = 'en'
) {
  const messages = locale === 'zh-CN' ? zhMessages : enMessages
  return render(
    <Provider defaultTheme="dark" enableSystem={false}>
      <NextIntlClientProvider locale={locale} messages={messages}>
        {ui}
      </NextIntlClientProvider>
    </Provider>
  )
}

describe('Dashboard UX, User Dropdown, Code Preview Header & PageTransition', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPathname.value = '/dashboard/settings'
    mockRenderPastePreviewAction.mockResolvedValue({
      data: {
        html: '<pre class="shiki"><code>export const a = 1;</code></pre>'
      }
    })
  })

  describe('Dashboard Sidebar (AsideNav)', () => {
    it('renders desktop & mobile nav with teal active state and zero hardcoded bg-gray-100', () => {
      const { container } = renderWithProviders(
        <AsideNav items={dashboardConfig.sidebarNavItems} />,
        'zh-CN'
      )

      // Both desktop sidebar and mobile pill nav render Settings as current page
      const activeSettingsLinks = screen.getAllByRole('link', {
        name: '设置',
        hidden: true
      })
      expect(activeSettingsLinks.length).toBe(2)
      for (const link of activeSettingsLinks) {
        expect(link).toHaveAttribute('aria-current', 'page')
      }

      // Localized Chinese sidebar labels present (no Chinese/English split)
      expect(
        screen.getAllByRole('link', { name: '概览', hidden: true }).length
      ).toBe(2)
      expect(
        screen.getAllByRole('link', { name: '片段', hidden: true }).length
      ).toBe(2)
      expect(
        screen.getAllByRole('link', { name: '通知', hidden: true }).length
      ).toBe(2)

      // Regression guard: hardcoded bg-gray-100 must never reappear
      expect(container.innerHTML).not.toContain('bg-gray-100')
    })
  })

  describe('User Dropdown Menu', () => {
    it('displays user identity header, dashboard navigation, and sign-out section in Chakra MenuContent', async () => {
      renderWithProviders(
        <Header
          session={{
            user: {
              id: 'u-42',
              name: 'a632079',
              email: 'i@a632079.me',
              avatarUrl: 'https://example.com/a.png',
              role: 1
            }
          }}
        />,
        'zh-CN'
      )

      const trigger = screen.getByRole('button', { name: 'a632079' })
      fireEvent.click(trigger)

      await waitFor(() => {
        expect(screen.getByText('i@a632079.me')).toBeInTheDocument()
      })

      expect(screen.getByText('a632079')).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: '概览' })).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: '片段' })).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: '设置' })).toBeInTheDocument()

      const signOutItem = screen.getByRole('menuitem', { name: '退出登录' })
      expect(signOutItem).toBeInTheDocument()
      fireEvent.click(signOutItem)

      await waitFor(() => {
        expect(mockSignOut).toHaveBeenCalledTimes(1)
      })
    })
  })

  describe('Dashboard Settings Cards (Profiles & Apps)', () => {
    it('preserves 2-column Profiles card with Gravatar identity, outline security/SSO actions, and linked badges', () => {
      renderWithProviders(
        <Profiles
          user={{
            id: 'u-1',
            name: 'a632079',
            email: 'i@a632079.me',
            avatar: null,
            avatarUrl: 'https://example.com/a.png',
            website: 'https://a632079.me',
            bio: 'Builder'
          }}
          ssos={[
            {
              id: 'github',
              name: 'GitHub',
              icon: <span data-testid="gh-icon" />,
              connected: true,
              linkedAccountId: 'acc-1'
            },
            {
              id: 'google',
              name: 'Google',
              icon: <span data-testid="g-icon" />,
              connected: false
            }
          ]}
          passkeysPromise={Promise.resolve([])}
        />,
        'zh-CN'
      )

      expect(screen.getByText('个人资料')).toBeInTheDocument()
      expect(screen.getByText('由 Gravatar 自动同步')).toBeInTheDocument()
      expect(screen.getByText('1 已绑定')).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /修改密码/ })
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /管理 Passkeys/ })
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /解绑 GitHub/ })
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /绑定 Google/ })
      ).toBeInTheDocument()
      expect(screen.getByText('已绑定')).toBeInTheDocument()
      expect(screen.getByText('未绑定')).toBeInTheDocument()
    })

    it('renders Apps preferences card with language and theme selects and persists locale via setLocaleAction', async () => {
      renderWithProviders(<AppSettings />, 'zh-CN')

      expect(screen.getByText('界面语言')).toBeInTheDocument()
      expect(screen.getByText('外观主题')).toBeInTheDocument()

      const langSelect = screen.getByDisplayValue('简体中文 (zh-CN)')
      fireEvent.change(langSelect, { target: { value: 'en' } })
      fireEvent.click(screen.getByRole('button', { name: '保存' }))

      await waitFor(() => {
        expect(mockSetLocaleAction).toHaveBeenCalledWith('en')
        expect(mockRouterRefresh).toHaveBeenCalledTimes(1)
      })
    })
  })

  describe('Code Preview Top Bar (doc#129@v4)', () => {
    it('renders pure language name without dot/Shiki tag, shows line count, and copies with feedback', async () => {
      const writeText = vi.fn(async () => {})
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText }
      })

      renderWithProviders(
        <CreateNormalSnippet defaultNickname="a632079" />,
        'zh-CN'
      )

      const comboboxes = screen.getAllByRole('combobox')
      fireEvent.change(comboboxes[0], { target: { value: 'TypeScript' } })
      const tsOption = await screen.findByText('TypeScript')
      fireEvent.click(tsOption)

      const textarea =
        screen.getByPlaceholderText('在此输入您的代码、片段或文本...')
      fireEvent.change(textarea, {
        target: { value: 'const a = 1\nconst b = 2\nconst c = 3' }
      })

      fireEvent.click(screen.getByRole('button', { name: '预览' }))

      await waitFor(() => {
        expect(mockRenderPastePreviewAction).toHaveBeenCalled()
      })

      const header = screen.getByTestId('snippet-preview-header')
      const langLabel = screen.getByTestId('preview-lang-label')
      expect(langLabel).toHaveTextContent('TypeScript')
      expect(langLabel.querySelector('span')).toBeNull()
      expect(header).not.toHaveTextContent(/Shiki/i)

      expect(screen.getByTestId('preview-line-count')).toHaveTextContent('3 行')

      const copyBtn = screen.getByTestId('preview-copy-button')
      expect(copyBtn).toHaveTextContent('复制')
      fireEvent.click(copyBtn)

      await waitFor(() => {
        expect(writeText).toHaveBeenCalledWith(
          'const a = 1\nconst b = 2\nconst c = 3'
        )
        expect(copyBtn).toHaveTextContent('已复制')
        expect(screen.getByTestId('snippet-preview-card')).toHaveAttribute(
          'data-copied',
          'true'
        )
      })
    })
  })

  describe('PageTransition & Auth Content motion', () => {
    it('renders PageTransition and AuthContent children cleanly', () => {
      renderWithProviders(
        <>
          <PageTransition>
            <div data-testid="transition-child">Dashboard Content</div>
          </PageTransition>
          <AuthContent>
            <div data-testid="auth-child">Sign In Card</div>
          </AuthContent>
        </>
      )

      expect(screen.getByTestId('transition-child')).toHaveTextContent(
        'Dashboard Content'
      )
      expect(screen.getByTestId('auth-child')).toHaveTextContent('Sign In Card')
    })
  })

  describe('Settings Dialogs Overlay, Portal Isolation & TwiceConfirmation i18n', () => {
    const sampleUser = {
      id: 'u-1',
      name: 'a632079',
      email: 'i@a632079.me',
      avatar: null,
      avatarUrl: 'https://example.com/a.png',
      website: 'https://a632079.me',
      bio: 'Builder'
    }

    it('keeps verification next to the locked email without submitting profile changes', async () => {
      renderWithProviders(
        <Profiles
          user={sampleUser}
          ssos={[]}
          passkeysPromise={Promise.resolve([])}
          verification="available"
        />
      )
      const field = screen
        .getByDisplayValue(sampleUser.email)
        .closest('[data-part="root"]')!
      const button = screen.getByRole('button', {
        name: enMessages.dashboard.settings.verifyEmail
      })
      expect(field).toContainElement(button)
      expect(field).toContainElement(
        screen.getByText(enMessages.dashboard.settings.unverified)
      )
      expect(button).toHaveAttribute('type', 'button')
      await waitFor(() => expect(button).toBeEnabled())
    })

    const sampleSsos = [
      {
        id: 'github' as const,
        name: 'GitHub',
        icon: <span data-testid="gh-icon" />,
        connected: true,
        linkedAccountId: 'acc-1'
      }
    ]

    it('mounts ManagePasskeysModal, ChangePasswordModal, and SSO unlink dialog via Portal outside Grid with backdrop and no nested close buttons', async () => {
      renderWithProviders(
        <Grid data-testid="settings-grid" gap={6}>
          <Profiles
            user={sampleUser}
            ssos={sampleSsos}
            passkeysPromise={Promise.resolve([])}
          />
        </Grid>,
        'zh-CN'
      )

      const settingsGrid = screen.getByTestId('settings-grid')
      expect(settingsGrid.children).toHaveLength(1)

      // 1. Open ManagePasskeysModal
      fireEvent.click(screen.getByRole('button', { name: /管理 Passkeys/ }))

      const passkeyDialog = await screen.findByRole('dialog', {
        name: '管理 Passkeys'
      })
      expect(document.body.contains(passkeyDialog)).toBe(true)
      expect(settingsGrid.contains(passkeyDialog)).toBe(false)
      expect(settingsGrid.children).toHaveLength(1)
      const backdrop = document.body.querySelector(
        '[data-scope="dialog"][data-part="backdrop"]'
      )
      const positioner = document.body.querySelector(
        '[data-scope="dialog"][data-part="positioner"]'
      )
      expect(backdrop).toBeInTheDocument()
      expect(positioner).toBeInTheDocument()
      expect(window.getComputedStyle(backdrop!).position).toBe('fixed')
      expect(window.getComputedStyle(positioner!).position).toBe('fixed')
      expect(passkeyDialog.querySelector('button button')).toBeNull()

      // Close ManagePasskeysModal
      fireEvent.click(screen.getByRole('button', { name: 'Close' }))
      await waitFor(() => {
        expect(
          screen.queryByRole('dialog', { name: '管理 Passkeys' })
        ).not.toBeInTheDocument()
      })

      // 2. Open ChangePasswordModal
      fireEvent.click(screen.getByRole('button', { name: /修改密码/ }))

      const passwordDialog = await screen.findByRole('dialog', {
        name: '修改密码'
      })
      expect(document.body.contains(passwordDialog)).toBe(true)
      expect(settingsGrid.contains(passwordDialog)).toBe(false)
      expect(settingsGrid.children).toHaveLength(1)
      expect(passwordDialog.querySelector('button button')).toBeNull()

      fireEvent.click(screen.getByRole('button', { name: 'Close' }))
      await waitFor(() => {
        expect(
          screen.queryByRole('dialog', { name: '修改密码' })
        ).not.toBeInTheDocument()
      })

      // 3. Open SSO unlink dialog
      fireEvent.click(screen.getByRole('button', { name: /解绑 GitHub/ }))

      const ssoDialog = await screen.findByRole('dialog', {
        name: '解绑 GitHub'
      })
      expect(document.body.contains(ssoDialog)).toBe(true)
      expect(settingsGrid.contains(ssoDialog)).toBe(false)
      expect(settingsGrid.children).toHaveLength(1)
      expect(ssoDialog.querySelector('button button')).toBeNull()
    })

    it('renders TwiceConfirmation with teal primary buttons and localized zh-CN & en copy', () => {
      const onSuccess = vi.fn()
      const { unmount } = renderWithProviders(
        <TwiceConfirmation userEmail="i@a632079.me" onSuccess={onSuccess} />,
        'zh-CN'
      )

      expect(screen.getByText('验证您的身份')).toBeInTheDocument()
      expect(
        screen.queryByText('Confirm Your identity')
      ).not.toBeInTheDocument()

      const expectTealSolid = (el: HTMLElement) => {
        const styles = window.getComputedStyle(el)
        const paletteSolid = styles
          .getPropertyValue('--chakra-colors-color-palette-solid')
          .trim()
        const tealSolid = styles
          .getPropertyValue('--chakra-colors-teal-solid')
          .trim()
        expect(paletteSolid).toBeTruthy()
        expect(paletteSolid).toBe(tealSolid)
      }

      const passkeyBtnZh = screen.getByRole('button', {
        name: '使用 Passkey 验证'
      })
      expectTealSolid(passkeyBtnZh)

      fireEvent.click(screen.getByRole('button', { name: '改用密码验证' }))
      expect(screen.getByPlaceholderText('当前密码')).toBeInTheDocument()
      const confirmBtnZh = screen.getByRole('button', { name: '确认' })
      expectTealSolid(confirmBtnZh)
      expect(
        screen.getByRole('button', { name: '改用 Passkey 验证' })
      ).toBeInTheDocument()

      unmount()

      renderWithProviders(
        <TwiceConfirmation userEmail="i@a632079.me" onSuccess={onSuccess} />,
        'en'
      )
      expect(screen.getByText('Confirm your identity')).toBeInTheDocument()
      const passkeyBtnEn = screen.getByRole('button', {
        name: 'Verify with Passkey'
      })
      expectTealSolid(passkeyBtnEn)

      fireEvent.click(
        screen.getByRole('button', { name: 'Use Password Instead' })
      )
      expect(
        screen.getByPlaceholderText('Current password')
      ).toBeInTheDocument()
      const confirmBtnEn = screen.getByRole('button', { name: 'Confirm' })
      expectTealSolid(confirmBtnEn)
      expect(
        screen.getByRole('button', { name: 'Use Passkey Instead' })
      ).toBeInTheDocument()
    })

    it('ensures all app dialogs import DialogContent from @/components/ui/dialog and avoid nested CloseButton', () => {
      const repoRoot = process.cwd()
      const modalFiles = [
        'app/(app)/dashboard/settings/_components/modal.tsx',
        'app/(app)/dashboard/settings/_components/button.tsx',
        'app/(app)/dashboard/snippets/_components/modal.tsx'
      ]

      for (const relPath of modalFiles) {
        const src = fs.readFileSync(path.join(repoRoot, relPath), 'utf8')
        expect(src).toMatch(
          /import\s+\{[^}]*DialogContent[^}]*\}\s+from\s+['"]@\/components\/ui\/dialog['"]/
        )
        expect(src).not.toMatch(
          /import\s+\{[^}]*DialogContent[^}]*\}\s+from\s+['"]@chakra-ui\/react['"]/
        )
        expect(src).not.toMatch(/<DialogCloseTrigger[^>]*>\s*<CloseButton/)
      }
    })
  })
})
