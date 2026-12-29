// @vitest-environment jsdom

import { Provider } from '@/components/ui/provider'
import { NotificationBell, InboxList } from '@/components/notifications'
import Editor, {
  mentionRange
} from '@/components/comments/BuiltinComposerEditor'
import { NextIntlClientProvider } from 'next-intl'
import messages from '@/messages/en.json'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import type { ReactNode } from 'react'

const { create, read, refresh, push } = vi.hoisted(() => ({
  create: vi.fn().mockResolvedValue({ data: { id: '1' } }),
  read: vi.fn().mockResolvedValue({ data: { count: 1 } }),
  push: vi.fn(),
  refresh: vi.fn()
}))
const issue = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ data: { required: false } })
)
vi.mock('@/actions/content-captcha', () => ({
  contentChallengeAction: issue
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
            unresolved: false,
            type: 'REPLY_TO_COMMENT',
            pasteId: 'p',
            commentId: '9007199254740993',
            targetFilename: 'a.ts',
            comment: { lineStart: 2, lineEnd: 4, targetRevision: 1 },
            title: 'Code',
            createdAt: '2026-12-29T00:00:00Z',
            excerpt: 'Hello'
          }
        ]
      }}
    />
  )
  const link = screen.getByRole('link', { name: /Hello/ })
  expect(link).toHaveTextContent('a.ts · v1 L2–L4')
  expect(link).toHaveAttribute(
    'href',
    '/v/p?comment=9007199254740993#comment-9007199254740993'
  )
  fireEvent.click(link)
  await waitFor(() => expect(read).toHaveBeenCalledWith({ id: 'n' }))
  expect(push).toHaveBeenCalledWith(link.getAttribute('href'))
})
it('switches in both directions, retaining the exact source until a rich edit', async () => {
  show(<Editor pasteId="p" initial="" revision={2} onDone={vi.fn()} />)
  const plain = () =>
    fireEvent.click(
      screen.getByRole('button', { name: messages.comments.source })
    )
  const rich = () =>
    fireEvent.click(
      screen.getByRole('button', { name: messages.comments.rich })
    )
  const field = () =>
    screen.getByRole('textbox', { name: messages.comments.source })
  const editor = () =>
    screen.getByRole('textbox', { name: messages.comments.write })
  await screen.findByRole('textbox', { name: messages.comments.write })
  plain()
  rich()
  expect(editor()).toBeVisible()
  for (const value of [
    '**hello**\n',
    '* one\n* two\n\n',
    '中文  \n下一行',
    '`<button>`',
    '~~~html\n<div>OK</div>\n~~~',
    '- [x] done',
    '|a|b|\n|-|-|\n|1|2|',
    '__bold__'
  ]) {
    plain()
    fireEvent.change(field(), { target: { value } })
    rich()
    expect(editor()).toBeVisible()
    plain()
    expect(field()).toHaveValue(value)
    rich()
  }
  expect(editor().querySelector('strong')).toHaveTextContent('bold')
  fireEvent.click(
    screen.getByRole('button', { name: messages.comments.mention })
  )
  plain()
  expect((field() as HTMLTextAreaElement).value).toContain('@')
  rich()
  expect(editor()).toHaveTextContent('@')
})

it('preserves draft text but replaces the challenge on reply changes and server errors', async () => {
  const make = () => ({
    data: {
      required: true,
      id: crypto.randomUUID(),
      action: 'comment_reply',
      siteKey: crypto.randomUUID(),
      expiresAt: Date.now() + 120000
    }
  })
  issue
    .mockResolvedValueOnce(make())
    .mockResolvedValueOnce(make())
    .mockResolvedValueOnce(make())
  const widget = vi
    .fn<
      (node: HTMLElement, opts: { callback: (value: string) => void }) => string
    >()
    .mockReturnValue('widget')
  const remove = vi.fn()
  vi.stubGlobal('turnstile', { render: widget, remove })
  const done = vi.fn()
  const page = (replyId: string) => (
    <Provider defaultTheme="light" enableSystem={false}>
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <Editor
          pasteId="p"
          initial="start"
          revision={2}
          replyId={replyId}
          onDone={done}
        />
      </NextIntlClientProvider>
    </Provider>
  )
  const view = render(page('1'))
  try {
    const input = screen.getByRole('textbox', { name: 'Markdown source' })
    fireEvent.change(input, { target: { value: 'my draft' } })
    await waitFor(() => expect(widget).toHaveBeenCalledOnce())
    act(() => widget.mock.calls[0][1].callback(crypto.randomUUID()))
    view.rerender(page('2'))
    await waitFor(() => expect(widget).toHaveBeenCalledTimes(2))
    expect(remove).toHaveBeenCalled()
    expect(input).toHaveValue('my draft')
    const submit = screen.getByRole('button', { name: 'Comment' })
    expect(submit).toBeDisabled()
    act(() => widget.mock.calls[1][1].callback(crypto.randomUUID()))
    create.mockResolvedValueOnce({ serverError: { message: 'Try again' } })
    fireEvent.click(submit)
    await waitFor(() => expect(widget).toHaveBeenCalledTimes(3))
    expect(input).toHaveValue('my draft')
    expect(done).not.toHaveBeenCalled()
    expect(submit).toBeDisabled()
  } finally {
    view.unmount()
    vi.unstubAllGlobals()
  }
})
