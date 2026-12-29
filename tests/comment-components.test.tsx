// @vitest-environment jsdom

import { Provider } from '@/components/ui/provider'
import { NotificationBell, InboxList } from '@/components/notifications'
import Editor, {
  mentionRange
} from '@/components/comments/BuiltinComposerEditor'
import { NextIntlClientProvider } from 'next-intl'
import messages from '@/messages/en.json'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import type { ReactNode } from 'react'

const { create, read, refresh, push } = vi.hoisted(() => ({
  create: vi.fn().mockResolvedValue({ data: { id: '1' } }),
  read: vi.fn().mockResolvedValue({ data: { count: 1 } }),
  push: vi.fn(),
  refresh: vi.fn()
}))
vi.mock('@/actions/comments', () => ({
  createCommentAction: create,
  listPasteMentionCandidatesAction: async () => ({
    data: [
      {
        displayName: 'Alice',
        userId: 'user1234',
        shortPublicId: '1234',
        roleTag: 'author'
      }
    ]
  })
}))
vi.mock('@/actions/notifications', () => ({
  recentNotificationsAction: async () => ({
    data: { items: [], more: false, count: 0 }
  }),
  markNotificationReadAction: read
}))
vi.mock('@/libs/navigation', () => ({
  Link: ({
    href,
    children,
    onClick
  }: {
    href: string
    children: ReactNode
    onClick: () => void
  }) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  ),
  useRouter: () => ({ push, refresh })
}))
function show(children: ReactNode) {
  return render(
    <Provider defaultTheme="light" enableSystem={false}>
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    </Provider>
  )
}
it('keeps unsupported Markdown intact and handles IME and mid-sentence mention replacement', async () => {
  expect(mentionRange('mail@example', 12)).toBeNull()
  expect(mentionRange('Hi @阿', 5)).toEqual({ from: 3, to: 5, query: '阿' })
  const initial = '<details>keep me</details>'
  show(<Editor pasteId="p" initial={initial} revision={2} onDone={vi.fn()} />)
  const input = screen.getByRole('textbox', {
    name: 'Markdown source'
  }) as HTMLTextAreaElement
  fireEvent.click(screen.getByRole('button', { name: 'Rich text' }))
  expect(
    await screen.findByText(messages.comments.fallback)
  ).toBeInTheDocument()
  expect(input.value).toBe(initial)
  fireEvent.change(input, {
    target: { value: 'Hi @Alworld', selectionStart: 6, selectionEnd: 6 }
  })
  const option = await screen.findByRole('option')
  expect(input.getAttribute('aria-activedescendant')).toBe(option.id)
  expect(option).toHaveAttribute('aria-selected', 'true')
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
  expect(input.value).toBe('Hi @Alworld')
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(input.value).toBe('Hi @Alice#1234 world')
  fireEvent.click(screen.getByRole('button', { name: 'Comment' }))
  await waitFor(() =>
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        content: input.value,
        mentionedUserIds: ['user1234']
      })
    )
  )
})

it('opens the bell from the keyboard and returns focus on Escape', async () => {
  show(<NotificationBell unread={3} />)
  const trigger = screen.getByRole('button', {
    name: 'Notifications (3 unread)'
  })
  trigger.focus()
  fireEvent.click(trigger)
  await screen.findByText(messages.dashboard.notifications.empty)
  fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' })
  await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'))
  expect(trigger).toHaveFocus()
})

it('marks only the selected notification and follows the decimal comment link', async () => {
  show(
    <InboxList
      filter="all"
      inbox={{
        more: false,
        items: [
          {
            id: 'n',
            name: 'Alice',
            avatar: null,
            read: false,
            type: 'REPLY_TO_COMMENT',
            pasteId: 'p',
            commentId: '9007199254740993',
            targetFilename: 'a.ts',
            title: 'Code',
            createdAt: '2026-12-29T00:00:00Z',
            excerpt: 'Hello'
          }
        ]
      }}
    />
  )
  const link = screen.getByRole('link', { name: /Hello/ })
  expect(link).toHaveAttribute(
    'href',
    '/v/p?comment=9007199254740993#comment-9007199254740993'
  )
  fireEvent.click(link)
  await waitFor(() => expect(read).toHaveBeenCalledWith({ id: 'n' }))
  expect(push).toHaveBeenCalledWith(link.getAttribute('href'))
})
