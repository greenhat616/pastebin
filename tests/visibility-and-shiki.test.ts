import { PasteType } from '@/enums/paste'
import { isPasteVisible, visiblePasteWhere } from '@/libs/prisma/visibility'
import {
  attrsToLines,
  getDisplayNameByLanguageID,
  getShikiAllSupportedLanguages,
  isSupportedShikiLanguage
} from '@/libs/shiki/languages'
import { CreateNormalSnippetFormSchema } from '@/libs/validation/paste'
import fs from 'node:fs'
import path from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockPrisma,
  mockAuth,
  mockNotFound,
  mockCodeToHTMLWithTransformers,
  mockToasterCreate
} = vi.hoisted(() => ({
  mockPrisma: {
    user: {
      findUnique: vi.fn(async () => ({
        id: 'user-1',
        name: 'Alice',
        email: 'alice@example.com',
        isSuspend: false,
        deletedAt: null,
        role: 1
      }))
    },
    $queryRaw: vi.fn(),
    paste: {
      findFirst: vi.fn(),
      findMany: vi.fn()
    }
  },
  mockAuth: vi.fn(),
  mockNotFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
  mockCodeToHTMLWithTransformers: vi.fn(async () => '<pre>ok</pre>'),
  mockToasterCreate: vi.fn()
}))

vi.mock('server-only', () => ({}))
vi.mock('@/env.mjs', () => ({
  env: {
    DB_ADAPTER: 'postgresql',
    NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
    NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR:
      'https://cravatar.cn/avatar/{hash}?d=mm&s=500',
    NEXTAUTH_SECRET: 'test-secret',
    AUTH_GITHUB_ID: 'gh-id',
    AUTH_GITHUB_SECRET: 'gh-secret',
    AUTH_GOOGLE_ID: 'google-id',
    AUTH_GOOGLE_SECRET: 'google-secret'
  }
}))
vi.mock('@/libs/prisma/client', () => ({
  default: mockPrisma,
  pasteTable: () => 'pastes'
}))
vi.mock('@/libs/auth', () => ({ getServerSession: mockAuth }))
vi.mock('@/libs/shiki', () => ({
  codeToHTMLWithTransformers: mockCodeToHTMLWithTransformers
}))
vi.mock('next/navigation', () => ({
  notFound: mockNotFound
}))
vi.mock('next/cache', () => ({
  io: vi.fn().mockResolvedValue(undefined),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn()
}))
vi.mock('next-intl', () => ({
  useLocale: vi.fn(() => 'en'),
  useTranslations: vi.fn(() => (k: string) => k),
  useMessages: vi.fn(() => ({}))
}))
vi.mock('next-intl/server', () => ({
  getLocale: vi.fn(async () => 'en'),
  getMessages: vi.fn(async () => ({})),
  getTimeZone: vi.fn(async () => 'UTC'),
  getTranslations: vi.fn(async () => (k: string) => k)
}))
vi.mock('@/components/ui/toaster', () => ({
  toaster: {
    create: mockToasterCreate
  }
}))
vi.mock('@/components/server-provider', () => ({
  IntlClientProvider: ({ children }: { children: unknown }) => children
}))
vi.mock('@/app/(app)/dashboard/_components/header', () => ({
  default: () => null
}))
vi.mock('@/app/(app)/dashboard/_components/shell', () => ({
  default: () => null
}))
vi.mock('@/app/(app)/dashboard/snippets/_components/button', () => ({
  AddButton: () => null
}))
vi.mock('@/app/(app)/dashboard/snippets/_components/snippet', () => ({
  default: () => null
}))
vi.mock('@/app/(app)/dashboard/snippets/_components/snippets-board', () => ({
  default: () => null
}))
vi.mock('@/app/(app)/v/[cuid]/_components/CodePreview', () => ({
  default: () => null
}))
vi.mock('@/app/(app)/v/[cuid]/_components/PasteDetailWorkbench', () => ({
  default: () => null,
  DetailHeaderActions: () => null
}))
vi.mock('@/app/(app)/v/[cuid]/_components/CodePreviewIntlProvider', () => ({
  default: () => null
}))

import SnippetsPage from '@/app/(app)/dashboard/snippets/page'
import ViewPage, { generateMetadata } from '@/app/(app)/v/[cuid]/page'
import { GET as getRawPaste } from '@/app/(app)/v/[cuid]/raw/route'

const FIXED_NOW = new Date('2026-12-28T12:00:00.000Z')

interface MockPasteRecord {
  id: string
  type: PasteType
  deletedAt: Date | null
  expiredAt: Date | null
  content: Array<{
    type: PasteType
    syntax: string
    filename: string
    content: string
  }>
  poster: string
  createdAt: Date
  user: null
}

function matchesWhere(
  record: MockPasteRecord,
  where: {
    id?: string
    deletedAt?: null
    OR?: Array<{ expiredAt: null } | { expiredAt: { gt: Date } }>
  }
): boolean {
  if (where.id && record.id !== where.id) return false
  if (where.deletedAt === null && record.deletedAt !== null) return false
  if (where.OR) {
    const ok = where.OR.some((cond) => {
      if (cond.expiredAt === null) return record.expiredAt === null
      if (
        typeof cond.expiredAt === 'object' &&
        cond.expiredAt !== null &&
        'gt' in cond.expiredAt
      ) {
        return (
          record.expiredAt !== null &&
          record.expiredAt.getTime() > cond.expiredAt.gt.getTime()
        )
      }
      return false
    })
    if (!ok) return false
  }
  return true
}

describe('P0-4 & P0-6: Paste Visibility, Shiki Split & UI Regression Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(FIXED_NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('visiblePasteWhere & isPasteVisible clock boundary tests', () => {
    it('builds exact deletedAt: null and expiredAt > now Prisma filter', () => {
      expect(visiblePasteWhere(FIXED_NOW)).toEqual({
        deletedAt: null,
        OR: [{ expiredAt: null }, { expiredAt: { gt: FIXED_NOW } }]
      })
    })

    it('distinguishes before-expiry, exact-expiry, after-expiry, never-expire, and soft-deleted', () => {
      const beforeExpiry = new Date(FIXED_NOW.getTime() + 1000)
      const exactExpiry = new Date(FIXED_NOW.getTime())
      const afterExpiry = new Date(FIXED_NOW.getTime() - 1000)

      expect(
        isPasteVisible({ deletedAt: null, expiredAt: beforeExpiry }, FIXED_NOW)
      ).toBe(true)
      expect(
        isPasteVisible({ deletedAt: null, expiredAt: null }, FIXED_NOW)
      ).toBe(true)
      expect(
        isPasteVisible({ deletedAt: null, expiredAt: exactExpiry }, FIXED_NOW)
      ).toBe(false)
      expect(
        isPasteVisible({ deletedAt: null, expiredAt: afterExpiry }, FIXED_NOW)
      ).toBe(false)
      expect(
        isPasteVisible(
          { deletedAt: afterExpiry, expiredAt: beforeExpiry },
          FIXED_NOW
        )
      ).toBe(false)
    })

    it('propagates database errors without rendering a fallback from stale data', async () => {
      const props = { params: Promise.resolve({ cuid: 'db-error' }) }
      mockPrisma.paste.findFirst.mockRejectedValueOnce(new Error('read failed'))
      await expect(generateMetadata(props)).rejects.toThrow('read failed')
      expect(mockCodeToHTMLWithTransformers).not.toHaveBeenCalled()
    })

    it('selects the exact filename, encodes inline UTF-8 and keeps unqualified Raw links', async () => {
      const name = "代码 #1'().ts"
      mockPrisma.paste.findFirst.mockResolvedValue({
        type: PasteType.Gist,
        content: [
          { filename: 'main.ts', content: 'one' },
          { filename: name, content: 'two' }
        ]
      })
      const request = (query: string) =>
        getRawPaste(new NextRequest('http://localhost/v/a/raw' + query), {
          params: Promise.resolve({ cuid: 'a' })
        })
      expect(await (await request('')).text()).toBe('one')
      for (const q of [
        '?filename=',
        '?filename=Main.ts',
        '?filename=%20main.ts',
        '?filename=missing'
      ])
        expect((await request(q)).status).toBe(404)
      const res = await request('?filename=' + encodeURIComponent(name))
      expect(await res.text()).toBe('two')
      expect(res.headers.get('x-content-type-options')).toBe('nosniff')
      expect(res.headers.get('content-disposition')).toBe(
        "inline; filename*=UTF-8''%E4%BB%A3%E7%A0%81%20%231%27%28%29.ts"
      )
    })
    it('synchronizes 200 vs 404 across /v/[cuid] and /v/[cuid]/raw at before/equal/after expiry', async () => {
      const records: Record<string, MockPasteRecord> = {
        active: {
          id: 'active',
          type: PasteType.Normal,
          deletedAt: null,
          expiredAt: new Date(FIXED_NOW.getTime() + 1000),
          content: [
            {
              type: PasteType.Normal,
              syntax: 'typescript',
              filename: '',
              content: 'const x = 1'
            }
          ],
          poster: 'Alice',
          createdAt: new Date(FIXED_NOW.getTime() - 60_000),
          user: null
        },
        equal: {
          id: 'equal',
          type: PasteType.Normal,
          deletedAt: null,
          expiredAt: new Date(FIXED_NOW.getTime()),
          content: [
            {
              type: PasteType.Normal,
              syntax: 'typescript',
              filename: '',
              content: 'expired-at-exact-ms'
            }
          ],
          poster: 'Alice',
          createdAt: new Date(FIXED_NOW.getTime() - 60_000),
          user: null
        },
        expired: {
          id: 'expired',
          type: PasteType.Normal,
          deletedAt: null,
          expiredAt: new Date(FIXED_NOW.getTime() - 1000),
          content: [
            {
              type: PasteType.Normal,
              syntax: 'typescript',
              filename: '',
              content: 'already-expired'
            }
          ],
          poster: 'Alice',
          createdAt: new Date(FIXED_NOW.getTime() - 60_000),
          user: null
        },
        deleted: {
          id: 'deleted',
          type: PasteType.Normal,
          deletedAt: new Date(FIXED_NOW.getTime() - 5000),
          expiredAt: null,
          content: [
            {
              type: PasteType.Normal,
              syntax: 'typescript',
              filename: '',
              content: 'soft-deleted'
            }
          ],
          poster: 'Alice',
          createdAt: new Date(FIXED_NOW.getTime() - 60_000),
          user: null
        }
      }

      mockPrisma.paste.findFirst.mockImplementation(async ({ where }) => {
        const rec = where?.id ? records[where.id] : undefined
        if (!rec) return null
        return matchesWhere(rec, where) ? rec : null
      })

      // Before expiry: both /raw and detail page succeed
      const rawActive = await getRawPaste(
        new NextRequest('http://localhost:3000/v/active/raw'),
        { params: Promise.resolve({ cuid: 'active' }) }
      )
      expect(rawActive.status).toBe(200)
      expect(await rawActive.text()).toBe('const x = 1')

      const detailActive = await ViewPage({
        params: Promise.resolve({ cuid: 'active' })
      })
      expect(detailActive).toBeTruthy()
      const detailQueryArg = mockPrisma.paste.findFirst.mock.calls.find(
        (c) => c[0]?.include?.user
      )?.[0]
      expect(detailQueryArg.where).toEqual({
        id: 'active',
        ...visiblePasteWhere(FIXED_NOW)
      })
      expect(detailQueryArg.include.user.select).not.toHaveProperty('password')

      // Equal to expiry, after expiry, and soft-deleted: BOTH /raw and /v/[cuid] return 404
      for (const cuid of ['equal', 'expired', 'deleted']) {
        const rawRes = await getRawPaste(
          new NextRequest(`http://localhost:3000/v/${cuid}/raw`),
          { params: Promise.resolve({ cuid }) }
        )
        expect(rawRes.status).toBe(404)

        const meta = await generateMetadata({
          params: Promise.resolve({ cuid })
        })
        expect(meta).toEqual({
          title: { absolute: 'metadata.notFound.title · app.name' },
          description: 'metadata.notFound.description',
          robots: { index: false }
        })
        await expect(
          ViewPage({ params: Promise.resolve({ cuid }) })
        ).rejects.toThrow('NEXT_NOT_FOUND')
      }
    })

    it('filters dashboard/snippets queries with visiblePasteWhere', async () => {
      mockAuth.mockResolvedValue({
        session: { id: 'sess-1', createdAt: FIXED_NOW },
        user: { id: 'user-1', name: 'Alice' }
      })
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          id: 'p1',
          title: 'Active snippet',
          createdAt: FIXED_NOW,
          expiredAt: null,
          description: '',
          syntax: 'text',
          type: PasteType.Normal
        }
      ])

      mockPrisma.$queryRaw.mockResolvedValueOnce([])
      await SnippetsPage({ searchParams: Promise.resolve({}) })
      expect(mockPrisma.$queryRaw).toHaveBeenCalledWith(
        expect.any(Array),
        'pastes',
        'user-1',
        FIXED_NOW
      )
      const sql = mockPrisma.$queryRaw.mock.calls[0][0].join('?')
      expect(sql).toContain('user_id = ? AND deleted_at IS NULL')
      expect(sql).toContain('(expired_at IS NULL OR expired_at > ?)')
    })
  })

  describe('Pure static Shiki languages & client bundle isolation', () => {
    it('provides static language lookups and line range parsing without runtime shiki', () => {
      expect(getShikiAllSupportedLanguages().length).toBeGreaterThan(150)
      expect(isSupportedShikiLanguage('typescript')).toBe(true)
      expect(isSupportedShikiLanguage('nonexistent-lang-xyz')).toBe(false)
      expect(getDisplayNameByLanguageID('typescript')).toBe('TypeScript')
      expect(getDisplayNameByLanguageID('custom')).toBe('Custom')
      expect(attrsToLines('1,3-5,8')).toEqual([1, 3, 4, 5, 8])
    })

    it('validates paste syntax against static languages without shiki/bundle/full', () => {
      const valid = CreateNormalSnippetFormSchema.safeParse({
        poster: 'Alice',
        syntax: 'typescript',
        expiration: 1800,
        content: 'const a = 1',
        redirect: 1
      })
      expect(valid.success).toBe(true)

      const plain = CreateNormalSnippetFormSchema.safeParse({
        poster: 'Alice',
        syntax: 'text',
        expiration: -1,
        content: 'hello',
        redirect: 0
      })
      expect(plain.success).toBe(true)

      const invalid = CreateNormalSnippetFormSchema.safeParse({
        poster: 'Alice',
        syntax: 'definitely-not-a-language',
        expiration: 1800,
        content: 'hello',
        redirect: 1
      })
      expect(invalid.success).toBe(false)
    })

    it('keeps shiki and shiki/bundle/full out of client components and validation schema', () => {
      const repoRoot = process.cwd()
      const clientOrSharedFiles = [
        'libs/shiki/languages.ts',
        'libs/validation/paste.ts',
        'components/form.tsx',
        'app/(app)/dashboard/snippets/_components/snippet.tsx',
        'app/(app)/v/[cuid]/_components/shiki/Header.tsx',
        'app/(app)/v/[cuid]/_components/shiki/LineNumbers.tsx'
      ]
      for (const relPath of clientOrSharedFiles) {
        const src = fs.readFileSync(path.join(repoRoot, relPath), 'utf8')
        expect(src).not.toMatch(/from\s+['"]shiki(?:\/[^'"]*)?['"]/)
        expect(src).not.toMatch(/from\s+['"]@\/libs\/shiki['"]/)
      }
    })
  })

  describe('UI bug fixes regression checks', () => {
    it('removes legacy hooks/toast.ts and handles clipboard toasts cleanly in CodePreview', () => {
      const repoRoot = process.cwd()
      expect(fs.existsSync(path.join(repoRoot, 'hooks/toast.ts'))).toBe(false)
      const codePreviewSrc = fs.readFileSync(
        path.join(repoRoot, 'app/(app)/v/[cuid]/_components/CodePreview.tsx'),
        'utf8'
      )
      expect(codePreviewSrc).not.toContain('useToastFeedback')
      expect(codePreviewSrc).toContain('navigator.clipboard.writeText')
      expect(codePreviewSrc).toContain("type: 'success'")
      expect(codePreviewSrc).toContain("type: 'error'")
    })

    it('removes unused fs import from snippets button and fixes Header platform & Chakra v3 modal handlers', () => {
      const repoRoot = process.cwd()
      const buttonSrc = fs.readFileSync(
        path.join(
          repoRoot,
          'app/(app)/dashboard/snippets/_components/button.tsx'
        ),
        'utf8'
      )
      expect(buttonSrc).not.toMatch(/from\s+['"](?:node:)?fs['"]/)

      const headerSrc = fs.readFileSync(
        path.join(repoRoot, 'app/(app)/_components/layout/Header.tsx'),
        'utf8'
      )
      expect(headerSrc).toContain('<Navigation platform="pc" />')

      const settingsModalSrc = fs.readFileSync(
        path.join(
          repoRoot,
          'app/(app)/dashboard/settings/_components/modal.tsx'
        ),
        'utf8'
      )
      expect(settingsModalSrc).not.toContain('if (!e) onClose()')
      expect(settingsModalSrc).toContain('if (!e.open) onClose()')
      expect(settingsModalSrc).toContain('onValueCommit=')

      const snippetsModalSrc = fs.readFileSync(
        path.join(
          repoRoot,
          'app/(app)/dashboard/snippets/_components/modal.tsx'
        ),
        'utf8'
      )
      expect(snippetsModalSrc).toContain('if (!e.open) onClose()')
    })
  })
})
