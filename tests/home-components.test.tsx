// @vitest-environment jsdom

import Announcement from '@/app/(app)/_components/home/Announcement'
import { Header } from '@/app/(app)/_components/layout/Header'
import { CreateNormalSnippet } from '@/components/form'
import { Provider } from '@/components/ui/provider'
import enMessages from '@/messages/en.json'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockSubmitPasteNormalAction,
  mockRenderPastePreviewAction,
  mockRouterPush,
  mockRouterRefresh,
  mockSignOut
} = vi.hoisted(() => ({
  mockSubmitPasteNormalAction: vi.fn(),
  mockRenderPastePreviewAction: vi.fn(),
  mockRouterPush: vi.fn(),
  mockRouterRefresh: vi.fn(),
  mockSignOut: vi.fn(async () => ({}))
}))

vi.mock('@/actions/content-captcha', () => ({
  contentChallengeAction: async () => ({ data: { required: false } })
}))
vi.mock('@/actions/paste', () => ({
  submitPasteNormalAction: mockSubmitPasteNormalAction,
  createGistAction: vi.fn(),
  renderPastePreviewAction: mockRenderPastePreviewAction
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
  usePathname: () => '/',
  useRouter: () => ({
    push: mockRouterPush,
    refresh: mockRouterRefresh
  })
}))

const segment = vi.hoisted(() => vi.fn(() => 'home'))
vi.mock('next/navigation', () => ({
  useSelectedLayoutSegment: segment,
  usePathname: () => '/'
}))

vi.mock('@/libs/auth/client', () => ({
  authClient: {
    signOut: mockSignOut
  }
}))

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <Provider defaultTheme="light" enableSystem={false}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {ui}
      </NextIntlClientProvider>
    </Provider>
  )
}

describe('Homepage & layout React components', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRenderPastePreviewAction.mockResolvedValue({
      data: { html: '<pre><code>const x = 1;</code></pre>' }
    })
    mockSubmitPasteNormalAction.mockResolvedValue({
      data: { id: 'paste_test_123' }
    })
  })

  describe('Announcement', () => {
    it('omits the notice in the admin workspace', () => {
      segment.mockReturnValueOnce('admin')
      renderWithProviders(<Announcement title="Public message" />)
      expect(screen.queryByText('Public message')).not.toBeInTheDocument()
    })
    it('renders nothing by default so no hardcoded dummy copy appears', () => {
      const { container } = renderWithProviders(<Announcement />)
      expect(container.querySelector('[data-scope="alert"]')).toBeNull()
      expect(
        screen.queryByText(/Your application has been received/i)
      ).not.toBeInTheDocument()
    })

    it('renders configured announcement content and dismisses cleanly on close', () => {
      renderWithProviders(
        <Announcement
          title="Maintenance Notice"
          description="Scheduled database upgrade tonight."
          status="info"
        />
      )

      expect(screen.getByText('Maintenance Notice')).toBeInTheDocument()
      expect(
        screen.getByText('Scheduled database upgrade tonight.')
      ).toBeInTheDocument()

      const closeButton = screen.getByRole('button', { name: /close/i })
      fireEvent.click(closeButton)

      expect(screen.queryByText('Maintenance Notice')).not.toBeInTheDocument()
    })
  })

  describe('CreateNormalSnippet', () => {
    it('renders all form fields, default nickname, syntax/expiration selectors, and live character count', () => {
      renderWithProviders(<CreateNormalSnippet defaultNickname="Alice" />)

      const posterInput = screen.getByPlaceholderText('Enter your nickname')
      expect(posterInput).toHaveValue('Alice')

      expect(screen.getAllByText('Plain Text').length).toBeGreaterThanOrEqual(1)
      expect(screen.getByText('30 Minutes')).toBeInTheDocument()
      expect(screen.getByText('0 / 65535 chars')).toBeInTheDocument()

      const contentInput = screen.getByPlaceholderText(
        'Enter your code, snippet, or text here...'
      )
      fireEvent.change(contentInput, { target: { value: 'hello world' } })

      expect(screen.getByText('11 / 65535 chars')).toBeInTheDocument()
      // Guard: preview action must NOT fire while editing
      expect(mockRenderPastePreviewAction).not.toHaveBeenCalled()
    })

    it('supports selecting a language and expiration option before submitting', async () => {
      const onSuccess = vi.fn()
      renderWithProviders(
        <CreateNormalSnippet defaultNickname="Dev" onSuccess={onSuccess} />
      )

      const comboboxes = screen.getAllByRole('combobox')
      expect(comboboxes.length).toBe(2)

      // Open Syntax select and choose TypeScript
      fireEvent.change(comboboxes[0], { target: { value: 'TypeScript' } })
      const tsOption = await screen.findByText('TypeScript')
      fireEvent.click(tsOption)

      // Open Expiration select and choose 1 Hour (3600s)
      fireEvent.keyDown(comboboxes[1], { key: 'ArrowDown' })
      const oneHourOption = await screen.findByText('1 Hour')
      fireEvent.click(oneHourOption)

      const contentInput = screen.getByPlaceholderText(
        'Enter your code, snippet, or text here...'
      )
      fireEvent.change(contentInput, {
        target: { value: 'const answer: number = 42' }
      })

      fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

      await waitFor(() => {
        expect(mockSubmitPasteNormalAction).toHaveBeenCalledWith({
          poster: 'Dev',
          syntax: 'typescript',
          expiration: 3600,
          content: 'const answer: number = 42',
          redirect: false
        })
      })
      expect(onSuccess).toHaveBeenCalledWith('paste_test_123')
    })

    it('switches to Preview mode via SegmentGroup and footer button, shows clean preview bar, and toggles back to Edit', async () => {
      renderWithProviders(<CreateNormalSnippet defaultNickname="Bob" />)

      const contentInput = screen.getByPlaceholderText(
        'Enter your code, snippet, or text here...'
      )
      fireEvent.change(contentInput, {
        target: { value: 'const x = 1;\nconst y = 2;' }
      })
      expect(mockRenderPastePreviewAction).not.toHaveBeenCalled()

      // Switch to Preview via footer outline button
      fireEvent.click(screen.getByRole('button', { name: 'Preview' }))

      await waitFor(() => {
        expect(mockRenderPastePreviewAction).toHaveBeenCalledWith({
          content: 'const x = 1;\nconst y = 2;',
          syntax: 'text'
        })
      })

      await waitFor(() => {
        expect(screen.getByTestId('snippet-preview-card')).toHaveTextContent(
          'const x = 1;'
        )
      })

      // Preview header bar: pure language name only (no Shiki badge), right line count + copy slot
      const previewHeader = screen.getByTestId('snippet-preview-header')
      expect(screen.getByTestId('preview-lang-label')).toHaveTextContent(
        'Plain Text'
      )
      expect(previewHeader).not.toHaveTextContent(/Shiki/i)
      expect(screen.getByTestId('preview-line-count')).toHaveTextContent(
        '2 lines'
      )
      expect(screen.getByTestId('preview-copy-button')).toBeInTheDocument()

      // Switch back to Edit via footer Back to Edit button
      fireEvent.click(screen.getByRole('button', { name: 'Back to Edit' }))

      expect(screen.getByTestId('snippet-preview-card')).toHaveAttribute(
        'hidden'
      )
    })

    it('submits valid snippet payload and calls onSuccess callback', async () => {
      const onSuccess = vi.fn()
      renderWithProviders(
        <CreateNormalSnippet defaultNickname="Carol" onSuccess={onSuccess} />
      )

      const contentInput = screen.getByPlaceholderText(
        'Enter your code, snippet, or text here...'
      )
      fireEvent.change(contentInput, {
        target: { value: 'console.log("hi")' }
      })

      const submitBtn = screen.getByRole('button', { name: 'Submit' })
      await waitFor(() => expect(submitBtn).toBeEnabled())
      fireEvent.click(submitBtn)

      await waitFor(() => {
        expect(mockSubmitPasteNormalAction).toHaveBeenCalledWith({
          poster: 'Carol',
          syntax: 'text',
          expiration: 1800,
          content: 'console.log("hi")',
          redirect: false
        })
      })

      await waitFor(() => {
        expect(onSuccess).toHaveBeenCalledWith('paste_test_123')
      })
    })
  })

  describe('Header', () => {
    it('renders navigation links, active Home state, theme toggle, and Sign In button for guests', () => {
      renderWithProviders(<Header session={null} />)

      expect(screen.getByText('Pesto')).toBeInTheDocument()
      const homeLink = screen.getByRole('link', { name: 'Home' })
      expect(homeLink).toHaveAttribute('aria-current', 'page')
      expect(screen.getByRole('link', { name: 'About' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
        'target',
        '_blank'
      )

      const signInButtons = screen.getAllByRole('button', { name: 'Sign In' })
      expect(signInButtons.length).toBeGreaterThanOrEqual(1)
      fireEvent.click(signInButtons[0])
      expect(mockRouterPush).toHaveBeenCalledWith(
        expect.stringMatching(/^\/auth\/signin\?callbackUrl=/)
      )
    })

    it('toggles mobile navigation drawer via hamburger button', () => {
      renderWithProviders(<Header session={null} />)

      const toggleBtn = screen.getByRole('button', {
        name: 'Toggle navigation menu'
      })
      expect(toggleBtn).toHaveAttribute('aria-expanded', 'false')

      fireEvent.click(toggleBtn)
      expect(toggleBtn).toHaveAttribute('aria-expanded', 'true')
      // Mobile drawer duplicates navigation links for mobile viewport
      expect(screen.getAllByRole('link', { name: 'Home' }).length).toBe(2)
    })

    it('renders authenticated controls instead of Sign In when session exists', () => {
      renderWithProviders(
        <Header
          session={{
            user: {
              id: 'u-1',
              name: 'Dana',
              email: 'dana@example.com',
              avatarUrl: 'https://example.com/avatar.png',
              role: 1
            }
          }}
        />
      )

      expect(
        screen.queryByRole('button', { name: 'Sign In' })
      ).not.toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Notifications' })
      ).toBeInTheDocument()
    })
  })
})
