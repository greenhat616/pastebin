// @vitest-environment jsdom

import CodePreview from '@/app/(app)/v/[cuid]/_components/CodePreview'
import LineReview, { useLineReview } from '@/components/comments/LineReview'
import { Provider } from '@/components/ui/provider'
import { PasteType } from '@/enums/paste'
import type { CommentItem } from '@/libs/comments/types'
import type { RenderedPasteFile } from '@/libs/dal/paste'
import enMessages from '@/messages/en.json'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import React, { useEffect } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/actions/comments', () => ({
  resolveCommentThreadAction: vi.fn().mockResolvedValue({ data: { ok: true } })
}))

vi.mock('@/actions/paste', () => ({
  renderPastePreviewAction: vi.fn().mockResolvedValue({
    data: { html: '<pre><code>highlighted</code></pre>' }
  })
}))

vi.mock('@/libs/navigation', () => ({
  Link: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: React.ReactNode
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn()
  })
}))

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <Provider defaultTheme="dark" enableSystem={false}>
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        {ui}
      </NextIntlClientProvider>
    </Provider>
  )
}

function makeComment(overrides: Partial<CommentItem> = {}): CommentItem {
  return {
    id: 'c-1',
    parentId: null,
    name: 'Reviewer',
    avatarUrl: null,
    author: false,
    mine: false,
    replyName: null,
    content: 'Please guard against zero rate.',
    html: '<p>Please guard against zero rate.</p>',
    mentions: [],
    targetFileId: 'f-ts',
    targetFilename: 'limiter.ts',
    targetRevision: 1,
    lineStart: 3,
    lineEnd: 4,
    lineSide: null,
    anchorSnippet: '  const ok = true',
    snippetHtml: undefined,
    resolved: false,
    canResolve: true,
    version: 1,
    edited: false,
    createdAt: '2026-12-29T12:00:00.000Z',
    ...overrides
  }
}

function ReviewHarness({
  items,
  onReady
}: {
  items: CommentItem[]
  onReady?: (jump: (item: CommentItem) => void) => void
}) {
  const review = useLineReview()
  const publish = review?.publish
  const jump = review?.jump
  useEffect(() => {
    publish?.({ items, signedIn: false })
  }, [items, publish])
  useEffect(() => {
    if (jump && onReady) onReady(jump)
  }, [jump, onReady])
  return null
}

function makeLines(count: number): string {
  return Array.from(
    { length: count },
    (_, i) => `const line${i + 1} = ${i + 1}`
  ).join('\n')
}

describe('Gist GitHub-style 3-layer folding (L1 File Cards, L2 Code Blocks, L3 Long File Truncation)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('L1: collapses/expands individual file cards, supports Collapse all / Expand all, and auto-expands when clicking a collapsed jump pill', () => {
    const files: RenderedPasteFile[] = [
      {
        id: 'f-1',
        type: PasteType.Gist,
        filename: 'rate-limiter.ts',
        syntax: 'typescript',
        content: 'export function run() {\n  const x = 1\n  return x\n}',
        tokens: null
      },
      {
        id: 'f-2',
        type: PasteType.Gist,
        filename: 'token-bucket.lua',
        syntax: 'lua',
        content: 'local k = KEYS[1]\nreturn k',
        tokens: null
      }
    ]
    const comment = makeComment({
      id: 'c-lua',
      targetFileId: 'f-2',
      targetFilename: 'token-bucket.lua',
      lineStart: 1,
      lineEnd: 2
    })

    const view = renderWithProviders(
      <LineReview pasteId="p1" files={files} revision={1} history={[]}>
        <ReviewHarness items={[comment]} />
        <CodePreview files={files} pasteId="p1" commentable />
      </LineReview>
    )

    // Collapse second file card
    const collapseLua = screen.getByRole('button', {
      name: 'Collapse token-bucket.lua'
    })
    expect(collapseLua).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(collapseLua)

    const expandLua = screen.getByRole('button', {
      name: 'Expand token-bucket.lua'
    })
    expect(expandLua).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('local k = KEYS[1]')).not.toBeInTheDocument()
    // Collapsed header retains language, line count, unresolved badge, Copy & Raw
    expect(screen.getByText('Lua')).toBeInTheDocument()
    expect(screen.getByText('1 open')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Raw' })).toHaveLength(2)

    // Clicking the jump pill for a collapsed file auto-expands it
    const jumpNav = screen.getByRole('navigation', { name: 'Jump to file' })
    const luaPill = Array.from(jumpNav.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('token-bucket.lua')
    )!
    fireEvent.click(luaPill)
    expect(
      screen.getByRole('button', { name: 'Collapse token-bucket.lua' })
    ).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('local k = KEYS[1]')).toBeInTheDocument()

    // Collapse all -> Expand all
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }))
    expect(screen.queryByText('local k = KEYS[1]')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Expand all' })
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }))
    expect(screen.getByText('local k = KEYS[1]')).toBeInTheDocument()
    view.unmount()
  })

  it('L2: folds code blocks with Teal unresolved comment badges and stays interactive in Pure Reading mode', async () => {
    const file: RenderedPasteFile = {
      id: 'f-ts',
      type: PasteType.Gist,
      filename: 'limiter.ts',
      syntax: 'typescript',
      content: [
        'export function consume(key: string) {',
        '  const cost = 1',
        '  const ok = key.length > 0',
        '  return ok ? cost : 0',
        '}'
      ].join('\n'),
      tokens: null
    }
    const comment = makeComment({
      id: 'c-1',
      targetFileId: 'f-ts',
      targetFilename: 'limiter.ts',
      lineStart: 3,
      lineEnd: 4
    })

    const view = renderWithProviders(
      <LineReview pasteId="p2" files={[file]} revision={1} history={[]}>
        <ReviewHarness items={[comment]} />
        <CodePreview files={[file]} pasteId="p2" commentable />
      </LineReview>
    )

    // Fold lines 1–5
    const foldBtn = screen.getByRole('button', { name: 'Fold lines 1–5' })
    fireEvent.click(foldBtn)

    expect(screen.getByText(/4 lines folded/)).toBeInTheDocument()
    expect(screen.queryByText('const cost = 1')).not.toBeInTheDocument()
    // Teal unresolved badge appears inside folded placeholder
    const badgeBtn = screen.getByRole('button', {
      name: '1 unresolved comment'
    })
    expect(badgeBtn).toBeInTheDocument()

    // Pure reading mode hides inline comment badge & + line buttons, while keeping folding intact
    fireEvent.click(
      screen.getByRole('button', { name: 'Hide inline comments' })
    )
    expect(
      screen.queryByRole('button', { name: '1 unresolved comment' })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Comment on line 1' })
    ).not.toBeInTheDocument()

    // Expand block while in Pure Reading mode (gutter chevron button)
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Expand lines 1–5' })[0]
    )
    expect(screen.getByText('const cost = 1')).toBeInTheDocument()

    // Exit Pure Reading mode, refold, then click unresolved comment badge to expand & jump
    fireEvent.click(
      screen.getByRole('button', { name: 'Show inline comments' })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Fold lines 1–5' }))
    fireEvent.click(
      screen.getByRole('button', { name: '1 unresolved comment' })
    )
    expect(screen.getByText('const cost = 1')).toBeInTheDocument()
    expect(
      screen.getByText('Please guard against zero rate.')
    ).toBeInTheDocument()
    view.unmount()
  })

  it('L3: truncates >300-line files in multi-file Gists to 120 lines and expands remaining lines on demand (500-line threshold for single file)', () => {
    const longFile: RenderedPasteFile = {
      id: 'f-long',
      type: PasteType.Gist,
      filename: 'schema.ts',
      syntax: 'typescript',
      content: makeLines(360),
      tokens: null
    }
    const shortFile: RenderedPasteFile = {
      id: 'f-short',
      type: PasteType.Gist,
      filename: 'index.ts',
      syntax: 'typescript',
      content: 'export const ready = true',
      tokens: null
    }

    // Single file with 360 lines (<= 500) should NOT truncate
    const single = renderWithProviders(
      <CodePreview files={[longFile]} pasteId="p3" />
    )
    expect(
      screen.queryByTestId('long-file-truncation-bar')
    ).not.toBeInTheDocument()
    expect(screen.getByText('const line360 = 360')).toBeInTheDocument()
    single.unmount()

    // Multi-file Gist with 360 lines (> 300) truncates to first 120 lines
    const multi = renderWithProviders(
      <CodePreview files={[shortFile, longFile]} pasteId="p3" />
    )
    expect(screen.getByTestId('long-file-truncation-bar')).toBeInTheDocument()
    expect(screen.getByText('const line120 = 120')).toBeInTheDocument()
    expect(screen.queryByText('const line121 = 121')).not.toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: 'Expand remaining 240 lines' })
    )
    expect(screen.getByText('const line360 = 360')).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: 'Collapse to first 120 lines' })
    )
    expect(screen.queryByText('const line121 = 121')).not.toBeInTheDocument()
    multi.unmount()
  })

  it('Deep-link coupling: jumping to a comment auto-expands collapsed file card (L1), folded block (L2), truncated lines (L3), and exits Pure Reading mode', async () => {
    const lines = [
      'export function deepTarget() {',
      ...Array.from(
        { length: 130 },
        (_, i) => `  const step${i + 2} = ${i + 2}`
      ),
      '}',
      ...Array.from({ length: 200 }, (_, i) => `const tail${i + 1} = ${i + 1}`)
    ]
    const files: RenderedPasteFile[] = [
      {
        id: 'f-a',
        type: PasteType.Gist,
        filename: 'a.ts',
        syntax: 'typescript',
        content: 'const a = 1',
        tokens: null
      },
      {
        id: 'f-b',
        type: PasteType.Gist,
        filename: 'deep.ts',
        syntax: 'typescript',
        content: lines.join('\n'),
        tokens: null
      }
    ]
    const deepComment = makeComment({
      id: 'c-deep',
      targetFileId: 'f-b',
      targetFilename: 'deep.ts',
      lineStart: 125,
      lineEnd: 126,
      content: 'Deep-linked issue inside L1+L2+L3',
      html: '<p>Deep-linked issue inside L1+L2+L3</p>'
    })

    let triggerJump: ((item: CommentItem) => void) | undefined
    const view = renderWithProviders(
      <LineReview pasteId="p4" files={files} revision={1} history={[]}>
        <ReviewHarness
          items={[deepComment]}
          onReady={(fn) => {
            triggerJump = fn
          }}
        />
        <CodePreview files={files} pasteId="p4" commentable />
      </LineReview>
    )

    // Expand full first so we can fold the 1..132 function block, then re-truncate, hide comments, and collapse file card
    fireEvent.click(screen.getByRole('button', { name: /Expand remaining/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Fold lines 1–132' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Collapse to first 120 lines' })
    )
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Hide inline comments' })[1]
    )
    fireEvent.click(screen.getByRole('button', { name: 'Collapse deep.ts' }))

    expect(
      screen.queryByText('Deep-linked issue inside L1+L2+L3')
    ).not.toBeInTheDocument()

    // Trigger notification / discussion deep-link jump
    expect(triggerJump).toBeDefined()
    triggerJump!(deepComment)

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Collapse deep.ts' })
      ).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('const step125 = 125')).toBeInTheDocument()
      expect(
        screen.getByText('Deep-linked issue inside L1+L2+L3')
      ).toBeVisible()
    })
    view.unmount()
  })
})
