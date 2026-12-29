// @vitest-environment jsdom

import Profiles from '@/app/[locale]/(app)/dashboard/settings/_components/profiles'
import ProfileSection from '@/app/[locale]/(app)/dashboard/settings/_components/profile-section'
import OAuthProvider from '@/app/[locale]/(auth)/auth/signin/_components/OAuthProvider'
import { Provider } from '@/components/ui/provider'
import { providers } from '@/libs/auth/providers'
import enMessages from '@/messages/en.json'
import zhMessages from '@/messages/zh-CN.json'
import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockEnabledProviders,
  mockGetCurrentSession,
  mockGetSafeUserProfileDTO,
  mockGetUserLinkedAccounts,
  mockGetUserPasskeys
} = vi.hoisted(() => ({
  mockEnabledProviders: vi.fn<() => ('github' | 'google')[]>(() => [
    'github',
    'google'
  ]),
  mockGetCurrentSession: vi.fn(),
  mockGetSafeUserProfileDTO: vi.fn(),
  mockGetUserLinkedAccounts: vi.fn(),
  mockGetUserPasskeys: vi.fn()
}))

vi.mock('server-only', () => ({}))

vi.mock('@/libs/auth/oauth', () => ({
  getEnabledOAuthProviders: mockEnabledProviders
}))

vi.mock('@/libs/dal/auth', () => ({
  getCurrentSession: mockGetCurrentSession
}))

vi.mock('@/libs/dal/user', () => ({
  getSafeUserProfileDTO: mockGetSafeUserProfileDTO,
  getUserLinkedAccounts: mockGetUserLinkedAccounts,
  getUserPasskeys: mockGetUserPasskeys
}))

vi.mock('@/actions/user', () => ({
  modifyProfileAction: vi.fn(),
  modifyPasswordAction: vi.fn()
}))

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn()
  })
}))

vi.mock('@/libs/auth/client', () => ({
  authClient: {
    signIn: {
      social: vi.fn(async () => ({}))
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

const sampleUser = {
  id: 'u-1',
  name: 'a632079',
  email: 'i@a632079.me',
  avatar: null,
  avatarUrl: 'https://example.com/a.png',
  website: 'https://a632079.me',
  bio: 'Builder'
}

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

describe('Optional OAuth Sign-In & Dashboard Settings UI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetCurrentSession.mockResolvedValue({
      session: { id: 'sess-1', createdAt: new Date() },
      user: { id: sampleUser.id, email: sampleUser.email }
    })
    mockGetSafeUserProfileDTO.mockResolvedValue(sampleUser)
    mockGetUserPasskeys.mockResolvedValue([])
  })

  describe('Sign-in OAuthProvider component', () => {
    it('renders divider and both GitHub and Google buttons when both providers are enabled', () => {
      renderWithProviders(<OAuthProvider providers={providers} />, 'en')

      expect(
        screen.getByText(enMessages.auth.signin.divider)
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /GitHub/ })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Google/ })).toBeInTheDocument()
    })

    it('renders only GitHub button when Google is omitted', () => {
      const githubOnly = providers.filter((p) => p.id === 'github')
      renderWithProviders(<OAuthProvider providers={githubOnly} />, 'en')

      expect(
        screen.getByText(enMessages.auth.signin.divider)
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /GitHub/ })).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /Google/ })
      ).not.toBeInTheDocument()
    })

    it('renders nothing (no divider and no OAuth buttons) when zero providers are enabled', () => {
      renderWithProviders(
        <div data-testid="oauth-slot">
          <OAuthProvider providers={[]} />
        </div>,
        'en'
      )

      expect(
        screen.queryByText(enMessages.auth.signin.divider)
      ).not.toBeInTheDocument()
      expect(screen.queryByRole('button')).not.toBeInTheDocument()
      expect(screen.getByTestId('oauth-slot')).toBeEmptyDOMElement()
    })
  })

  describe('Dashboard Settings ProfileSection & Profiles SSO filtering', () => {
    it('shows only enabled GitHub provider when Google is disabled and unlinked', async () => {
      mockEnabledProviders.mockReturnValue(['github'])
      mockGetUserLinkedAccounts.mockResolvedValue([])

      const element = await ProfileSection()
      expect(element).not.toBeNull()
      renderWithProviders(element!, 'zh-CN')

      expect(screen.getByText('SSO')).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /绑定 GitHub/ })
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /Google/ })
      ).not.toBeInTheDocument()
    })

    it('keeps an already-linked disabled provider visible for unlinking while hiding unlinked disabled providers', async () => {
      mockEnabledProviders.mockReturnValue(['github'])
      mockGetUserLinkedAccounts.mockResolvedValue([
        { id: 'acc-google-1', providerId: 'google' }
      ])

      const element = await ProfileSection()
      expect(element).not.toBeNull()
      renderWithProviders(element!, 'zh-CN')

      expect(
        screen.getByRole('button', { name: /绑定 GitHub/ })
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /解绑 Google/ })
      ).toBeInTheDocument()
    })

    it('hides the SSO section completely when zero providers are enabled and user has no linked accounts', async () => {
      mockEnabledProviders.mockReturnValue([])
      mockGetUserLinkedAccounts.mockResolvedValue([])

      const element = await ProfileSection()
      expect(element).not.toBeNull()
      renderWithProviders(element!, 'zh-CN')

      expect(screen.getByText('个人资料')).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /修改密码/ })
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /管理 Passkeys/ })
      ).toBeInTheDocument()
      expect(screen.queryByText('SSO')).not.toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /GitHub|Google/ })
      ).not.toBeInTheDocument()
    })

    it('hides the SSO section cleanly when Profiles receives empty ssos array', () => {
      renderWithProviders(
        <Profiles
          user={sampleUser}
          ssos={[]}
          passkeysPromise={Promise.resolve([])}
        />,
        'en'
      )

      expect(screen.getByText('Profiles')).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /Change Password/ })
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /Manage Passkeys/ })
      ).toBeInTheDocument()
      expect(screen.queryByText('SSO')).not.toBeInTheDocument()
    })
  })
})
