// @vitest-environment jsdom

import SnippetsBoard from '@/app/(app)/dashboard/snippets/_components/snippets-board'
import LineReview from '@/components/comments/LineReview'
import CodePreview from '@/app/(app)/v/[cuid]/_components/CodePreview'
import { FileDiffPanel } from '@/app/(app)/v/[cuid]/_components/FileDiffPanel'
import PasteDetailWorkbench from '@/app/(app)/v/[cuid]/_components/PasteDetailWorkbench'
import { CreateNormalSnippet } from '@/components/form'
import { Provider } from '@/components/ui/provider'
import { PasteType } from '@/enums/paste'
import type {
  CachedRenderedPaste,
  PasteRevisionDTO,
  UserVisibleSnippetDTO
} from '@/libs/dal/paste'
import { computeLineDiff, computeMultiFileDiff } from '@/libs/diff'
import {
  clearDraft,
  DRAFT_STORAGE_KEY,
  DRAFT_TTL_MS,
  primaryFile,
  LEGACY_DRAFT_KEY,
  readDraft,
  writeDraft
} from '@/libs/draft'
import enMessages from '@/messages/en.json'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockSubmitPasteNormalAction,
  mockCreateGistAction,
  mockRenderPastePreviewAction,
  mockCommitPasteRevisionAction,
  mockRevertPasteRevisionAction,
  mockUpgradePasteToGistAction,
  mockDeletePasteAction,
  mockGetRevisionDiffTokensAction,
  mockRouterRefresh
} = vi.hoisted(() => ({
  mockSubmitPasteNormalAction: vi.fn(),
  mockCreateGistAction: vi.fn(),
  mockRenderPastePreviewAction: vi.fn(),
  mockCommitPasteRevisionAction: vi.fn(),
  mockRevertPasteRevisionAction: vi.fn(),
  mockUpgradePasteToGistAction: vi.fn(),
  mockDeletePasteAction: vi.fn(),
  mockGetRevisionDiffTokensAction: vi.fn(),
  mockRouterRefresh: vi.fn()
}))

vi.mock('@/actions/content-captcha', () => ({
  contentChallengeAction: async () => ({ data: { required: false } })
}))
vi.mock('@/actions/comments', () => ({ resolveCommentThreadAction: vi.fn() }))

vi.mock('@/actions/paste', () => ({
  searchExtraFilenamesAction: vi.fn(async ({ query }: { query: string }) => ({
    data: query === 'fourth.md' ? ['gist_87654321'] : []
  })),
  submitPasteNormalAction: mockSubmitPasteNormalAction,
  createGistAction: mockCreateGistAction,
  renderPastePreviewAction: mockRenderPastePreviewAction,
  commitPasteRevisionAction: mockCommitPasteRevisionAction,
  revertPasteRevisionAction: mockRevertPasteRevisionAction,
  upgradePasteToGistAction: mockUpgradePasteToGistAction,
  deletePasteAction: mockDeletePasteAction,
  getRevisionDiffTokensAction: mockGetRevisionDiffTokensAction
}))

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
    push: vi.fn(),
    replace: vi.fn(),
    refresh: mockRouterRefresh
  })
}))

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <Provider defaultTheme="dark" enableSystem={false}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {ui}
      </NextIntlClientProvider>
    </Provider>
  )
}

describe('Pesto Dual-Mode Workbench, Draft Persistence, Diff & Dashboard Snippets', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    mockRenderPastePreviewAction.mockResolvedValue({
      data: { html: '<pre><code>highlighted</code></pre>' }
    })
    mockSubmitPasteNormalAction.mockResolvedValue({
      data: { id: 'paste_quick_1' }
    })
    mockCreateGistAction.mockResolvedValue({
      data: { id: 'paste_gist_1' }
    })
    mockCommitPasteRevisionAction.mockResolvedValue({
      data: { id: 'gist_1', version: 3, shortHash: 'ef9012' }
    })
    mockRevertPasteRevisionAction.mockResolvedValue({
      data: { id: 'gist_1', version: 3, shortHash: 'aa1122' }
    })
    mockUpgradePasteToGistAction.mockResolvedValue({
      data: { id: 'norm_1', type: PasteType.Gist, currentVersion: 1 }
    })
    mockDeletePasteAction.mockResolvedValue({
      data: { id: 'norm_1' }
    })
    mockGetRevisionDiffTokensAction.mockResolvedValue({
      data: { version: 2, files: {} }
    })
  })

  it('selects a range from the gutter and toggles clean reading without losing the range', async () => {
    const file = {
      type: PasteType.Gist,
      filename: 'main.ts',
      id: 'main',
      content: 'one\ntwo\nthree',
      syntax: 'typescript',
      tokens: null
    }
    const view = renderWithProviders(
      <LineReview pasteId="p" files={[file]} revision={1}>
        <CodePreview commentable pasteId="p" files={[file]} />
      </LineReview>
    )
    const byLine = (n: number) =>
      screen.getByRole('button', { name: 'Comment on line ' + n })
    fireEvent.click(byLine(3))
    fireEvent.click(byLine(1), { shiftKey: true })
    expect(screen.getByText('L1–L3')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Sign in to comment' })
    ).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: 'Hide inline comments' })
    )
    expect(
      screen.queryByRole('button', { name: 'Comment on line 1' })
    ).toBeNull()
    expect(screen.getByText('L1–L3')).not.toBeVisible()
    fireEvent.click(
      screen.getByRole('button', { name: 'Show inline comments' })
    )
    expect(screen.getByText('L1–L3')).toBeVisible()
    view.unmount()
  })
  describe('libs/diff (LCS Unified Diff)', () => {
    it('computes accurate additions, deletions, and context rows', () => {
      const diff = computeLineDiff(
        'line 1\nline 2\nline 3',
        'line 1\nline 2 modified\nline 3\nline 4'
      )
      expect(diff.added).toBe(2)
      expect(diff.removed).toBe(1)
      expect(diff.rows.map((r) => r.type)).toEqual([
        'ctx',
        'del',
        'add',
        'ctx',
        'add'
      ])
    })

    it('handles empty inputs and identical texts cleanly', () => {
      expect(computeLineDiff('', '')).toEqual({
        rows: [],
        added: 0,
        removed: 0
      })

      const init = computeLineDiff('', 'a\nb')
      expect(init.added).toBe(2)
      expect(init.removed).toBe(0)

      const same = computeLineDiff('same\ntext', 'same\r\ntext')
      expect(same.added).toBe(0)
      expect(same.removed).toBe(0)
      expect(same.rows).toHaveLength(2)
    })
  })

  describe('libs/draft (localStorage 24h TTL)', () => {
    it('migrates v1 without refreshing TTL and preserves a recoverable copy on quota failure', () => {
      const legacy = {
        v: 1,
        mode: 'gist',
        title: 'keep',
        savedAt: 10,
        expiresAt: 1234,
        content: 'hello',
        syntax: 'python',
        commitMessage: 'init'
      }
      localStorage.setItem(LEGACY_DRAFT_KEY, JSON.stringify(legacy))
      const set = vi
        .spyOn(Storage.prototype, 'setItem')
        .mockImplementationOnce(() => {
          throw Error('quota')
        })
      expect(readDraft(11)?.files[0].content).toBe('hello')
      expect(localStorage.getItem(LEGACY_DRAFT_KEY)).toBeTruthy()
      set.mockRestore()
      expect(readDraft(12)).toMatchObject({
        v: 2,
        savedAt: 10,
        expiresAt: 1234,
        files: [primaryFile('hello', 'python')],
        title: 'keep',
        commitMessage: 'init'
      })
      expect(localStorage.getItem(LEGACY_DRAFT_KEY)).toBeNull()
      expect(readDraft(1234)).toBeNull()
    })
    it('persists, reads, expires after 24h TTL, and clears safely', () => {
      const t0 = 1_700_000_000_000
      const saved = writeDraft(
        {
          mode: 'gist',
          poster: 'Alice',
          title: 'My Draft',
          description: 'Desc',
          expiration: -1,
          commitMessage: 'init',
          files: [primaryFile('const x = 1', 'typescript')]
        },
        t0
      )
      expect(saved?.expiresAt).toBe(t0 + DRAFT_TTL_MS)

      const hydrated = readDraft(t0 + 1000)
      expect(hydrated?.title).toBe('My Draft')
      expect(hydrated?.files[0].content).toBe('const x = 1')

      // Expired draft is automatically purged
      const expired = readDraft(t0 + DRAFT_TTL_MS + 1)
      expect(expired).toBeNull()
      expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull()

      // Corrupted JSON is purged gracefully
      window.localStorage.setItem(DRAFT_STORAGE_KEY, '{bad json')
      expect(readDraft()).toBeNull()
      expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull()

      writeDraft(
        {
          mode: 'quick',
          poster: 'Bob',
          title: '',
          description: '',
          expiration: 1800,
          commitMessage: '',
          files: [primaryFile('abc')]
        },
        t0
      )
      clearDraft()
      expect(readDraft(t0)).toBeNull()
    })
  })

  describe('Homepage Dual-Mode Workbench', () => {
    it('hides mode switcher completely for guests and allows optional inline title/description', async () => {
      const onSuccess = vi.fn()
      renderWithProviders(
        <CreateNormalSnippet
          defaultNickname="GuestUser"
          isAuthenticated={false}
          onSuccess={onSuccess}
        />
      )

      expect(screen.queryByTestId('workbench-mode-bar')).not.toBeInTheDocument()

      // Inline optional metadata disclosure
      fireEvent.click(screen.getByTestId('toggle-inline-metadata'))
      const titleInput = screen.getByLabelText('Title')
      const descInput = screen.getByLabelText('Description')
      fireEvent.change(titleInput, { target: { value: 'Quick Config' } })
      fireEvent.change(descInput, { target: { value: 'Nginx snippet' } })

      const textarea = screen.getByPlaceholderText(
        'Enter your code, snippet, or text here...'
      )
      fireEvent.change(textarea, { target: { value: 'server { listen 80; }' } })

      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled()
      )
      fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

      await waitFor(() => {
        expect(mockSubmitPasteNormalAction).toHaveBeenCalledWith({
          poster: 'GuestUser',
          title: 'Quick Config',
          description: 'Nginx snippet',
          syntax: 'text',
          expiration: 1800,
          content: 'server { listen 80; }',
          redirect: false
        })
      })
    })

    it('shows Quick/Gist mode switcher for logged-in users, preserves draft across switches, and submits Gist', async () => {
      const onSuccess = vi.fn()
      renderWithProviders(
        <CreateNormalSnippet
          defaultNickname="Alice"
          isAuthenticated
          onSuccess={onSuccess}
        />
      )

      expect(screen.getByTestId('workbench-mode-bar')).toBeInTheDocument()

      const textarea = screen.getByPlaceholderText(
        'Enter your code, snippet, or text here...'
      )
      fireEvent.change(textarea, {
        target: { value: 'export const version = 1' }
      })

      // Switch to Gist mode — typed code must stay intact
      fireEvent.click(screen.getByTestId('mode-tab-gist'))
      expect(screen.getByTestId('gist-metadata-section')).toBeInTheDocument()
      expect(screen.getByTestId('gist-commit-box')).toBeInTheDocument()
      expect(textarea).toHaveValue('export const version = 1')

      fireEvent.change(
        screen.getByPlaceholderText('e.g. Prisma 7 cache guard helper'),
        { target: { value: 'Versioned Helper' } }
      )
      fireEvent.change(screen.getByPlaceholderText('Initial commit'), {
        target: { value: 'feat: initial helper' }
      })

      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Create Gist (v1)' })
        ).toBeEnabled()
      )
      fireEvent.click(screen.getByRole('button', { name: 'Create Gist (v1)' }))

      await waitFor(() => {
        expect(mockCreateGistAction).toHaveBeenCalledWith({
          poster: 'Alice',
          title: 'Versioned Helper',
          description: undefined,
          expiration: -1,
          files: [primaryFile('export const version = 1')],
          commitMessage: 'feat: initial helper',
          redirect: false
        })
      })
      expect(onSuccess).toHaveBeenCalledWith('paste_gist_1')
    })

    it('keeps additional files across Quick Paste and respects manual syntax overrides', async () => {
      renderWithProviders(
        <CreateNormalSnippet
          isAuthenticated
          defaultNickname="Alice"
          initialMode="gist"
          onSuccess={vi.fn()}
        />
      )
      fireEvent.change(screen.getByLabelText('Content of file 1'), {
        target: { value: 'one' }
      })
      fireEvent.click(screen.getByRole('button', { name: 'Add file' }))
      const name = screen.getByLabelText('Filename 2')
      fireEvent.change(name, { target: { value: 'app.ts' } })
      expect(screen.getByLabelText('Language for file 2')).toHaveDisplayValue(
        'Auto · typescript'
      )
      fireEvent.change(screen.getByLabelText('Language for file 2'), {
        target: { value: 'python' }
      })
      fireEvent.change(name, { target: { value: 'FILE1.txt' } })
      expect(screen.getByRole('alert')).toHaveTextContent('unique')
      fireEvent.change(name, { target: { value: 'app.js' } })
      fireEvent.change(screen.getByLabelText('Content of file 2'), {
        target: { value: 'two' }
      })
      fireEvent.click(screen.getByTestId('mode-tab-quick'))
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled()
      )
      fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
      await waitFor(() =>
        expect(mockSubmitPasteNormalAction).toHaveBeenCalledWith(
          expect.objectContaining({ content: 'one' })
        )
      )
      await waitFor(() =>
        expect(readDraft()?.files[1]).toMatchObject({
          content: 'two',
          syntax: 'python',
          syntaxManual: true
        })
      )
      fireEvent.click(screen.getByTestId('mode-tab-gist'))
      expect(screen.getByLabelText('Content of file 2')).toHaveValue('two')
    })
    it('restores saved localStorage draft on mount and clears it when Clear is clicked', async () => {
      writeDraft({
        mode: 'quick',
        poster: 'RestoredUser',
        title: 'Saved Title',
        description: 'Saved Desc',
        expiration: 1800,
        commitMessage: '',
        files: [primaryFile('restored code line')]
      })

      renderWithProviders(<CreateNormalSnippet isAuthenticated={false} />)

      await waitFor(() => {
        expect(screen.getByTestId('draft-status-bar')).toBeInTheDocument()
      })
      expect(
        screen.getByPlaceholderText('Enter your code, snippet, or text here...')
      ).toHaveValue('restored code line')

      fireEvent.click(screen.getByTestId('clear-draft-button'))

      expect(screen.queryByTestId('draft-status-bar')).not.toBeInTheDocument()
      expect(
        screen.getByPlaceholderText('Enter your code, snippet, or text here...')
      ).toHaveValue('')
      expect(readDraft()).toBeNull()
    })

    it('resets form fields and clears localStorage draft after Normal submit even past the 300ms debounce', async () => {
      const onSuccess = vi.fn()
      renderWithProviders(
        <CreateNormalSnippet
          defaultNickname="GuestUser"
          isAuthenticated={false}
          onSuccess={onSuccess}
        />
      )

      // Allow mount hydration frame to complete
      await new Promise((r) => setTimeout(r, 20))

      fireEvent.click(screen.getByTestId('toggle-inline-metadata'))
      fireEvent.change(screen.getByLabelText('Title'), {
        target: { value: 'Temp Title' }
      })
      fireEvent.change(screen.getByLabelText('Description'), {
        target: { value: 'Temp Desc' }
      })
      const textarea = screen.getByPlaceholderText(
        'Enter your code, snippet, or text here...'
      )
      fireEvent.change(textarea, { target: { value: 'const resetMe = true' } })

      // Submit immediately while debounced draft timer is still pending
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled()
      )
      fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

      await waitFor(() => {
        expect(onSuccess).toHaveBeenCalledWith('paste_quick_1')
      })

      expect(textarea).toHaveValue('')
      expect(screen.getByTestId('toggle-inline-metadata')).toHaveAttribute(
        'aria-expanded',
        'false'
      )
      expect(readDraft()).toBeNull()

      // Wait beyond DRAFT_DEBOUNCE_MS (300ms) to confirm no stale draft is written back
      await new Promise((r) => setTimeout(r, 360))
      expect(readDraft()).toBeNull()
      expect(textarea).toHaveValue('')
    })

    it('resets multi-file Gist fields and localStorage draft after Gist submit even past the 300ms debounce', async () => {
      const onSuccess = vi.fn()
      renderWithProviders(
        <CreateNormalSnippet
          defaultNickname="Alice"
          isAuthenticated
          initialMode="gist"
          onSuccess={onSuccess}
        />
      )

      await new Promise((r) => setTimeout(r, 20))

      fireEvent.change(
        screen.getByPlaceholderText('e.g. Prisma 7 cache guard helper'),
        { target: { value: 'Multi File Gist' } }
      )
      fireEvent.change(screen.getByLabelText('Content of file 1'), {
        target: { value: 'file one content' }
      })
      fireEvent.click(screen.getByRole('button', { name: 'Add file' }))
      fireEvent.change(screen.getByLabelText('Content of file 2'), {
        target: { value: 'file two content' }
      })
      fireEvent.change(screen.getByPlaceholderText('Initial commit'), {
        target: { value: 'feat: two files' }
      })

      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Create Gist (v1)' })
        ).toBeEnabled()
      )
      fireEvent.click(screen.getByRole('button', { name: 'Create Gist (v1)' }))

      await waitFor(() => {
        expect(onSuccess).toHaveBeenCalledWith('paste_gist_1')
      })

      expect(
        screen.getByPlaceholderText('e.g. Prisma 7 cache guard helper')
      ).toHaveValue('')
      expect(screen.getByPlaceholderText('Initial commit')).toHaveValue('')
      expect(screen.getByLabelText('Content of file 1')).toHaveValue('')
      expect(screen.queryByLabelText('Content of file 2')).toBeNull()
      expect(readDraft()).toBeNull()

      await new Promise((r) => setTimeout(r, 360))
      expect(readDraft()).toBeNull()
    })
  })

  describe('Detail Page PasteDetailWorkbench (Revisions, Diff, Edit & Commit)', () => {
    const samplePaste: CachedRenderedPaste = {
      id: 'gist_1',
      title: 'Cache Guard',
      description: 'TTL checker',
      excerpt: 'const v = 2',
      poster: 'Alice',
      type: PasteType.Gist,
      syntax: 'typescript',
      currentVersion: 2,
      userId: 'user-1',
      files: [
        {
          type: PasteType.Gist,
          syntax: 'typescript',
          filename: '',
          content: 'const v = 2\nexport default v',
          renderedHtml: '<pre><code>const v = 2</code></pre>'
        }
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      expiredAt: null,
      deletedAt: null,
      authorAvatarUrl: 'https://example.com/a.png'
    }

    const sampleRevisions: PasteRevisionDTO[] = [2, 1].map((version) => ({
      id: 'rev_' + version,
      version,
      shortHash: version === 2 ? 'b2c3d4' : 'a1b2c3',
      message: version === 2 ? 'feat: export default' : 'Initial commit',
      syntax: 'typescript',
      fileCount: 1,
      createdAt: new Date().toISOString()
    }))
    const initial = [{ ...samplePaste.files[0], content: 'const v = 1' }]
    function pair(version: number) {
      return {
        data: {
          version,
          files: {},
          snapshots: {
            before: version === 2 ? initial : [],
            after: version === 2 ? samplePaste.files : initial
          }
        }
      }
    }
    beforeEach(() => {
      mockGetRevisionDiffTokensAction.mockImplementation(async ({ version }) =>
        pair(version)
      )
    })

    it('separates file Raw links, clipboard content, snapshot and Diff controls', async () => {
      const files = [
        { ...samplePaste.files[0], id: 'a', filename: 'main.ts' },
        {
          ...samplePaste.files[0],
          id: 'b',
          filename: '文 #2.ts',
          content: 'second'
        }
      ]
      const clipboard = vi.fn().mockResolvedValue(undefined)
      const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: clipboard },
        configurable: true
      })
      try {
        const view = renderWithProviders(
          <CodePreview files={files} pasteId="gist_1" />
        )
        expect(screen.getAllByRole('link', { name: 'Raw' })[1]).toHaveAttribute(
          'href',
          '/v/gist_1/raw?filename=' + encodeURIComponent('文 #2.ts')
        )
        fireEvent.click(screen.getAllByRole('button', { name: 'Copy' })[1])
        await screen.findByText('Copied')
        expect(clipboard).toHaveBeenCalledWith('second')
        fireEvent.click(screen.getByRole('button', { name: 'Copy all' }))
        expect(clipboard).toHaveBeenLastCalledWith(
          '--- main.ts ---\nconst v = 2\nexport default v\n\n--- 文 #2.ts ---\nsecond'
        )
        view.unmount()
      } finally {
        if (original) Object.defineProperty(navigator, 'clipboard', original)
        else Reflect.deleteProperty(navigator, 'clipboard')
      }
      const snap = renderWithProviders(
        <CodePreview
          files={files.map(({ content, syntax, filename, type }) => ({
            content,
            syntax,
            filename,
            type
          }))}
        />
      )
      expect(screen.queryByRole('link', { name: 'Raw' })).toBeNull()
      await screen.findAllByText('highlighted')
      snap.unmount()
      const { entries } = computeMultiFileDiff(
        [{ ...files[0], filename: 'before.ts' }],
        files
      )
      renderWithProviders(<FileDiffPanel entries={entries} />)
      expect(
        screen.getByText('File renamed without content changes.')
      ).toBeVisible()
      fireEvent.click(screen.getByRole('button', { name: /^A .*2.ts/ }))
      expect(
        screen.getByText('File renamed without content changes.')
      ).not.toBeVisible()
      fireEvent.click(screen.getByRole('button', { expanded: true }))
      expect(screen.queryByRole('table')).toBeNull()
    })

    it('renders Shiki dual-theme syntax tokens, old|new gutters, word-diff highlights, and Unified/Split toggle in FileDiffPanel', () => {
      const { entries } = computeMultiFileDiff(
        [
          {
            id: 'f1',
            filename: 'server.ts',
            syntax: 'typescript',
            content: 'const mode = "plain"\nexport default mode'
          }
        ],
        [
          {
            id: 'f1',
            filename: 'server.ts',
            syntax: 'typescript',
            content: 'const mode = "shiki"\nexport default mode'
          }
        ]
      )

      const { container } = renderWithProviders(
        <FileDiffPanel
          entries={entries}
          syntaxTokens={{
            'id:f1': {
              oldLines: [
                [
                  {
                    content: 'const',
                    lightColor: '#D32F2F',
                    darkColor: '#81A1C1'
                  },
                  {
                    content: ' mode = ',
                    lightColor: '#24292E',
                    darkColor: '#D8DEE9'
                  },
                  {
                    content: '"plain"',
                    lightColor: '#22863A',
                    darkColor: '#A3BE8C'
                  }
                ],
                [
                  {
                    content: 'export default mode',
                    lightColor: '#D32F2F',
                    darkColor: '#81A1C1'
                  }
                ]
              ],
              newLines: [
                [
                  {
                    content: 'const',
                    lightColor: '#D32F2F',
                    darkColor: '#81A1C1'
                  },
                  {
                    content: ' mode = ',
                    lightColor: '#24292E',
                    darkColor: '#D8DEE9'
                  },
                  {
                    content: '"shiki"',
                    lightColor: '#22863A',
                    darkColor: '#A3BE8C'
                  }
                ],
                [
                  {
                    content: 'export default mode',
                    lightColor: '#D32F2F',
                    darkColor: '#81A1C1'
                  }
                ]
              ]
            }
          }}
        />
      )

      // Default Unified table with dual-theme Shiki CSS variables and word-diff marks
      expect(screen.getByRole('table')).toHaveAttribute(
        'data-diff-view',
        'unified'
      )
      expect(screen.getByText('TypeScript')).toBeInTheDocument()
      const marks = container.querySelectorAll('mark')
      expect(marks.length).toBeGreaterThanOrEqual(2)
      expect(marks[0].textContent).toBe('plain')
      expect(marks[1].textContent).toBe('shiki')

      const styledSpan = container.querySelector('span[style*="--shiki-dark"]')
      expect(styledSpan).not.toBeNull()
      expect(screen.queryByTestId('diff-word-toggle')).toBeNull()

      // Switch to Split view — word-diff marks remain active automatically
      fireEvent.click(screen.getByTestId('diff-view-split'))
      expect(screen.getByRole('table')).toHaveAttribute(
        'data-diff-view',
        'split'
      )
      expect(container.querySelectorAll('mark').length).toBeGreaterThanOrEqual(
        2
      )

      // Switch back to Unified
      fireEvent.click(screen.getByTestId('diff-view-unified'))
      expect(screen.getByRole('table')).toHaveAttribute(
        'data-diff-view',
        'unified'
      )
    })

    it('fetches Shiki diff tokens on demand and caches them per revision in PasteDetailWorkbench', async () => {
      renderWithProviders(
        <PasteDetailWorkbench
          paste={samplePaste}
          revisions={sampleRevisions}
          isOwner={false}
          locale="en"
        >
          <div>SSR Code</div>
        </PasteDetailWorkbench>
      )

      // Not called while on Code tab
      expect(mockGetRevisionDiffTokensAction).not.toHaveBeenCalled()

      // Open Revisions tab -> fetches v2 once
      fireEvent.click(screen.getByTestId('detail-tab-revisions'))
      await waitFor(() => {
        expect(mockGetRevisionDiffTokensAction).toHaveBeenCalledTimes(1)
        expect(mockGetRevisionDiffTokensAction).toHaveBeenCalledWith({
          pasteId: 'gist_1',
          includeSnapshots: true,
          version: 2
        })
      })

      await screen.findByTestId('unified-diff-panel')
      // Switch to v1 -> fetches v1 once
      fireEvent.click(screen.getByTestId('revision-item-v1'))
      await waitFor(() => {
        expect(mockGetRevisionDiffTokensAction).toHaveBeenCalledTimes(2)
        expect(mockGetRevisionDiffTokensAction).toHaveBeenLastCalledWith({
          pasteId: 'gist_1',
          includeSnapshots: true,
          version: 1
        })
      })

      await screen.findByTestId('unified-diff-panel')
      // Switch back to v2 -> cache hit, no extra fetch!
      fireEvent.click(screen.getByTestId('revision-item-v2'))
      await new Promise((r) => setTimeout(r, 30))
      expect(mockGetRevisionDiffTokensAction).toHaveBeenCalledTimes(2)
    })
    it('ignores late responses, retries failure and opens the selected snapshot', async () => {
      const late = Promise.withResolvers<ReturnType<typeof pair>>()
      mockGetRevisionDiffTokensAction
        .mockReturnValueOnce(late.promise)
        .mockResolvedValueOnce({ serverError: { code: 'NOT_FOUND' } })
      renderWithProviders(
        <PasteDetailWorkbench
          paste={samplePaste}
          revisions={sampleRevisions}
          isOwner={false}
          locale="en"
        >
          <div>SSR Code</div>
        </PasteDetailWorkbench>
      )
      fireEvent.click(screen.getByTestId('detail-tab-revisions'))
      fireEvent.click(screen.getByTestId('revision-item-v1'))
      fireEvent.click(await screen.findByText('Retry loading revision'))
      await screen.findByTestId('unified-diff-panel')
      late.resolve(pair(2))
      fireEvent.click(await screen.findByText('View snapshot'))
      expect(await screen.findByTestId('snapshot-banner')).toHaveTextContent(
        'Snapshot v1'
      )
      fireEvent.click(screen.getByText('Back to latest'))
      expect(screen.getByText('SSR Code')).toBeVisible()
    })

    it('allows owner to inspect revisions diff, rollback older version, and commit new revision', async () => {
      renderWithProviders(
        <PasteDetailWorkbench
          paste={samplePaste}
          revisions={sampleRevisions}
          isOwner
          locale="en"
        >
          <div data-testid="ssr-code-slot">SSR Code</div>
        </PasteDetailWorkbench>
      )

      expect(screen.getByTestId('ssr-code-slot')).toBeInTheDocument()
      expect(screen.getByTestId('detail-tab-revisions')).toBeInTheDocument()
      expect(screen.getByTestId('detail-tab-edit')).toBeInTheDocument()

      // Switch to Revisions tab
      fireEvent.click(screen.getByTestId('detail-tab-revisions'))
      expect(
        await screen.findByTestId('unified-diff-panel')
      ).toBeInTheDocument()

      // Select older v1 revision and trigger rollback
      fireEvent.click(screen.getByTestId('revision-item-v1'))
      const rollbackBtn = await screen.findByTestId('rollback-revision-button')
      expect(rollbackBtn).not.toBeDisabled()
      fireEvent.click(rollbackBtn)

      await waitFor(() => {
        expect(mockRevertPasteRevisionAction).toHaveBeenCalledWith({
          pasteId: 'gist_1',
          targetVersion: 1
        })
        expect(mockRouterRefresh).toHaveBeenCalled()
      })

      // Switch to Edit & Commit tab and commit v3
      fireEvent.click(screen.getByTestId('detail-tab-edit'))
      const commitBtn = await screen.findByTestId('commit-revision-button')
      expect(commitBtn).toHaveTextContent('Commit v3')
      fireEvent.click(commitBtn)

      await waitFor(() => {
        expect(mockCommitPasteRevisionAction).toHaveBeenCalledWith(
          expect.objectContaining({
            pasteId: 'gist_1',
            title: 'Cache Guard',
            files: [
              expect.objectContaining({
                syntax: 'typescript',
                filename: 'file1.ts'
              })
            ]
          })
        )
      })
    })

    it('hides Edit & Commit tab and Rollback button for non-owners', async () => {
      renderWithProviders(
        <PasteDetailWorkbench
          paste={samplePaste}
          revisions={sampleRevisions}
          isOwner={false}
          locale="en"
        >
          <div>SSR Code</div>
        </PasteDetailWorkbench>
      )

      expect(screen.queryByTestId('detail-tab-edit')).not.toBeInTheDocument()
      fireEvent.click(screen.getByTestId('detail-tab-revisions'))
      await screen.findByTestId('unified-diff-panel')
      expect(
        screen.queryByTestId('rollback-revision-button')
      ).not.toBeInTheDocument()
    })
  })

  describe('Dashboard SnippetsBoard (Filters, Search, Excerpt & Upgrade)', () => {
    const items: UserVisibleSnippetDTO[] = [
      {
        id: 'norm_12345678',
        fileCount: 1,
        filenames: [],
        title: '',
        description: null,
        excerpt: 'SELECT * FROM users LIMIT 10;',
        syntax: 'sql',
        type: PasteType.Normal,
        currentVersion: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
        expiredAt: new Date(Date.now() + 3600_000)
      },
      {
        id: 'gist_87654321',
        fileCount: 4,
        filenames: ['cache.ts', 'db.prisma', 'nginx.conf'],
        title: 'Prisma Cache Guard',
        description: 'Checks real-time TTL before returning cached paste',
        excerpt: 'export async function getVisibleRenderedPaste()',
        syntax: 'typescript',
        type: PasteType.Gist,
        currentVersion: 3,
        createdAt: new Date(),
        updatedAt: new Date(),
        expiredAt: null
      }
    ]

    it('filters by Quick Paste / Gist, searches across metadata & excerpt, and upgrades Normal to Gist', async () => {
      renderWithProviders(
        <SnippetsBoard initialSnippets={items} locale="en" timeZone="UTC" />
      )

      expect(screen.getByText('Untitled #norm_123')).toBeInTheDocument()
      expect(
        screen.getByTestId('snippet-excerpt-norm_12345678')
      ).toHaveTextContent('SELECT * FROM users LIMIT 10;')
      expect(screen.getByText('Prisma Cache Guard')).toBeInTheDocument()
      expect(screen.getByText('v3')).toBeInTheDocument()

      expect(screen.getByText('4 files')).toBeInTheDocument()
      fireEvent.change(screen.getByTestId('snippets-search-input'), {
        target: { value: 'NGINX' }
      })
      expect(screen.getByText('nginx.conf')).toBeInTheDocument()
      expect(screen.queryByText('Untitled #norm_123')).not.toBeInTheDocument()
      fireEvent.change(screen.getByTestId('snippets-search-input'), {
        target: { value: '' }
      })
      fireEvent.change(screen.getByTestId('snippets-search-input'), {
        target: { value: 'fourth.md' }
      })
      expect(await screen.findByText('Prisma Cache Guard')).toBeInTheDocument()
      fireEvent.change(screen.getByTestId('snippets-search-input'), {
        target: { value: '' }
      })
      // Filter to Gist only
      fireEvent.click(screen.getByTestId('snippets-filter-gist'))
      expect(screen.queryByText('Untitled #norm_123')).not.toBeInTheDocument()
      expect(screen.getByText('Prisma Cache Guard')).toBeInTheDocument()

      // Back to All and search by excerpt text
      fireEvent.click(screen.getByTestId('snippets-filter-all'))
      fireEvent.change(screen.getByTestId('snippets-search-input'), {
        target: { value: 'SELECT * FROM' }
      })
      expect(screen.getByText('Untitled #norm_123')).toBeInTheDocument()
      expect(screen.queryByText('Prisma Cache Guard')).not.toBeInTheDocument()

      // Upgrade Normal paste to Gist
      fireEvent.click(screen.getByTestId('upgrade-snippet-norm_12345678'))
      await waitFor(() => {
        expect(mockUpgradePasteToGistAction).toHaveBeenCalledWith({
          pasteId: 'norm_12345678'
        })
      })
    })
  })
})
