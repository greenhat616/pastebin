import { PasteType } from '@/enums/paste'
import { Role } from '@/enums/user'
import {
  formatDateTime,
  formatFullDate,
  formatPasteType,
  formatRelativeTime
} from '@/utils/formatter'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockPrisma,
  mockGetCurrentSession,
  mockGetCurrentUserAuthRecord,
  mockCodeToHTMLWithTransformers,
  mockCacheTag,
  mockCacheLife,
  mockRevalidateTag,
  mockRevalidatePath
} = vi.hoisted(() => ({
  mockPrisma: {
    $transaction: vi.fn((write) => write(mockPrisma)),
    $queryRaw: vi.fn().mockResolvedValue([{ role: 1 }]),
    paste: {
      findFirst: vi.fn(),
      updateMany: vi.fn()
    }
  },
  mockGetCurrentSession: vi.fn(),
  mockGetCurrentUserAuthRecord: vi.fn(),
  mockCodeToHTMLWithTransformers: vi.fn(
    async (code: string) => `<pre><code>${code}</code></pre>`
  ),
  mockCacheTag: vi.fn(),
  mockCacheLife: vi.fn(),
  mockRevalidateTag: vi.fn(),
  mockRevalidatePath: vi.fn()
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
  appTable: (name: string) => name
}))
vi.mock('@/libs/dal/auth', () => ({
  getCurrentSession: mockGetCurrentSession,
  getCurrentUserAuthRecord: mockGetCurrentUserAuthRecord
}))
vi.mock('@/libs/shiki', () => ({
  codeToHTML: vi.fn(async (code: string) => `<pre>${code}</pre>`),
  tokenizeCodeLines: vi.fn(async (content: string) => [[{ content }]]),
  codeToHTMLWithTransformers: mockCodeToHTMLWithTransformers
}))
vi.mock('next/cache', () => ({
  cacheTag: mockCacheTag,
  io: vi.fn().mockResolvedValue(undefined),
  cacheLife: mockCacheLife,
  revalidateTag: mockRevalidateTag,
  revalidatePath: mockRevalidatePath
}))
vi.mock('next/navigation', () => ({
  redirect: vi.fn()
}))
vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => {
    const t = (key: string) => key
    t.has = () => false
    return t
  })
}))

import { deletePasteAction } from '@/actions/paste'
import {
  getVisibleRenderedPaste,
  invalidatePasteCache,
  pasteCacheTag
} from '@/libs/dal/paste'

function findFilesByExt(dir: string, ext: string): string[] {
  const results: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === '.next' ||
      entry.name === '.git' ||
      entry.name === 'generated'
    ) {
      continue
    }
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...findFilesByExt(full, ext))
    } else if (entry.name.endsWith(ext)) {
      results.push(full)
    }
  }
  return results
}

describe('Phase 4: React Compiler, Native Intl, Tailwind v4 & Next 16 Cache Components', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('Native Intl date formatters (zero dayjs)', () => {
    const sampleDate = new Date('2026-12-28T06:30:45.000Z')

    it('formats YYYY-MM-DD HH:mm:ss accurately across time zones', () => {
      expect(formatDateTime(sampleDate, { timeZone: 'UTC' })).toBe(
        '2026-12-28 06:30:45'
      )
      expect(formatDateTime(sampleDate, { timeZone: 'Asia/Shanghai' })).toBe(
        '2026-12-28 14:30:45'
      )
      expect(formatDateTime('invalid-date')).toBe('')
    })

    it('formats localized full dates for en and zh-CN', () => {
      const enFormatted = formatFullDate(sampleDate, {
        locale: 'en',
        timeZone: 'UTC'
      })
      const zhFormatted = formatFullDate(sampleDate, {
        locale: 'zh-CN',
        timeZone: 'Asia/Shanghai'
      })
      expect(enFormatted).toContain('2026')
      expect(enFormatted).toContain('06:30')
      expect(zhFormatted).toContain('2026')
      expect(zhFormatted).toContain('14:30')
      expect(formatFullDate('not-a-date')).toBe('')
    })

    it('formats relative future and past times via Intl.RelativeTimeFormat', () => {
      const now = new Date('2026-12-28T12:00:00.000Z')
      const in30Min = new Date(now.getTime() + 30 * 60 * 1000)
      const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)

      expect(formatRelativeTime(in30Min, { locale: 'en', now })).toBe(
        'in 30 minutes'
      )
      expect(formatRelativeTime(in30Min, { locale: 'zh-CN', now })).toContain(
        '30分钟后'
      )
      expect(formatRelativeTime(twoDaysAgo, { locale: 'en', now })).toBe(
        '2 days ago'
      )
      expect(formatRelativeTime('invalid', { locale: 'en', now })).toBe('')
    })

    it('formats PasteType enum values', () => {
      expect(formatPasteType(PasteType.Normal)).toBe('Normal')
      expect(formatPasteType(PasteType.Gist)).toBe('Gist')
      expect(formatPasteType(999 as PasteType)).toBe('Unknown')
    })
  })

  describe('Next 16 use cache & real-time expiration guard', () => {
    const fixedNow = new Date('2026-12-28T12:00:00.000Z')

    afterEach(() => {
      vi.useRealTimers()
    })

    it('tags cached highlights with paste-${cuid} and enforces real-time expiredAt > now', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(fixedNow)
      const expiresAt = new Date(fixedNow.getTime() + 60_000)
      mockPrisma.paste.findFirst.mockResolvedValue({
        id: 'cuid-123',
        poster: 'Alice',
        type: PasteType.Normal,
        content: [
          {
            type: PasteType.Normal,
            syntax: 'typescript',
            filename: '',
            content: 'const answer = 42'
          }
        ],
        createdAt: new Date(fixedNow.getTime() - 10_000),
        expiredAt: expiresAt,
        deletedAt: null,
        user: {
          id: 'u-1',
          email: 'alice@example.com',
          name: 'Alice',
          avatar: null
        }
      })

      // Only the highlighted HTML is cached.
      const before = await getVisibleRenderedPaste('cuid-123')
      expect(before).not.toBeNull()
      expect(before?.files[0].renderedHtml).toBe(
        '<pre><code>const answer = 42</code></pre>'
      )
      expect(mockCacheTag).toHaveBeenCalledWith('paste-cuid-123')
      expect(mockCacheLife).toHaveBeenCalledWith('hours')

      // Exact expiry & after expiry: request-layer guard returns null immediately
      vi.setSystemTime(expiresAt)
      const atExactExpiry = await getVisibleRenderedPaste('cuid-123')
      expect(atExactExpiry).toBeNull()

      vi.setSystemTime(new Date(expiresAt.getTime() + 1000))
      expect(await getVisibleRenderedPaste('cuid-123')).toBeNull()
      expect(mockCodeToHTMLWithTransformers).toHaveBeenCalledTimes(1)
      vi.setSystemTime(fixedNow)
      mockCodeToHTMLWithTransformers.mockImplementationOnce(async () => {
        vi.setSystemTime(expiresAt)
        return '<pre>late</pre>'
      })
      expect(await getVisibleRenderedPaste('cuid-123')).toBeNull()
    })

    it('keeps line-review tokens separate from HTML for identical code', async () => {
      const file = { syntax: 'typescript', content: 'const x = 1' }
      mockPrisma.paste.findFirst.mockResolvedValueOnce({
        id: 'line-review',
        type: PasteType.Gist,
        createdAt: fixedNow,
        expiredAt: null,
        deletedAt: null,
        content: [
          { ...file, filename: 'x.ts' },
          { ...file, filename: '' }
        ]
      })
      const result = await getVisibleRenderedPaste('line-review')
      expect(result?.files[0].tokens).toEqual([[{ content: file.content }]])
      expect(result?.files[0].renderedHtml).toBeUndefined()
      expect(result?.files[1].renderedHtml).toBe(
        '<pre><code>const x = 1</code></pre>'
      )
      expect(result?.files[1].tokens).toBeUndefined()
      expect(mockCacheTag).toHaveBeenCalledWith('paste-line-review')
    })

    it('immediately invalidates paste cache tag on invalidatePasteCache and deletePasteAction', async () => {
      expect(pasteCacheTag('abc')).toBe('paste-abc')
      invalidatePasteCache('abc')
      expect(mockRevalidateTag).toHaveBeenCalledWith('paste-abc', { expire: 0 })

      vi.clearAllMocks()

      mockGetCurrentSession.mockResolvedValue({
        session: { id: 'sess-1', createdAt: fixedNow },
        user: { id: 'user-1', email: 'alice@example.com' }
      })
      mockGetCurrentUserAuthRecord.mockResolvedValue({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
        avatar: null,
        website: null,
        bio: null,
        role: Role.User,
        isSuspend: false,
        deletedAt: null
      })
      mockPrisma.paste.updateMany.mockResolvedValue({ count: 1 })

      const res = await deletePasteAction({ id: 'paste-owned' })
      expect(res?.data).toEqual({ id: 'paste-owned' })
      expect(mockRevalidateTag).toHaveBeenCalledWith(
        'paste-comments-paste-owned',
        { expire: 0 }
      )
      expect(mockRevalidateTag).toHaveBeenCalledWith('paste-paste-owned', {
        expire: 0
      })
      expect(mockRevalidatePath).toHaveBeenCalledWith('/dashboard/snippets')

      // Non-owned or missing paste returns NOT_FOUND without revalidating
      vi.clearAllMocks()
      mockGetCurrentSession.mockResolvedValue({
        session: { id: 'sess-1', createdAt: fixedNow },
        user: { id: 'user-1', email: 'alice@example.com' }
      })
      mockGetCurrentUserAuthRecord.mockResolvedValue({
        id: 'user-1',
        email: 'alice@example.com',
        name: 'Alice',
        avatar: null,
        website: null,
        bio: null,
        role: Role.User,
        isSuspend: false,
        deletedAt: null
      })
      mockPrisma.paste.updateMany.mockResolvedValue({ count: 0 })

      const missing = await deletePasteAction({ id: 'paste-foreign' })
      expect(missing?.serverError?.code).toBe('NOT_FOUND')
      expect(mockRevalidateTag).not.toHaveBeenCalled()
    })
  })

  describe('Phase 4 config, hooks, Tailwind v4 & Sass/Stylelint cleanup invariants', () => {
    const repoRoot = process.cwd()

    it('enables reactCompiler and cacheComponents in next.config.js', () => {
      const nextCfgSrc = fs.readFileSync(
        path.join(repoRoot, 'next.config.js'),
        'utf8'
      )
      expect(nextCfgSrc).toContain('reactCompiler: true')
      expect(nextCfgSrc).toContain('cacheComponents: true')
    })

    it('uses useDeferredValue and isPreview guard in components/form.tsx without ahooks', () => {
      const formSrc = fs.readFileSync(
        path.join(repoRoot, 'components/form.tsx'),
        'utf8'
      )
      expect(formSrc).toContain('useDeferredValue')
      expect(formSrc).toContain('if (!isPreview) return')
      expect(formSrc).not.toContain('ahooks')
    })

    it('declares use cache and cacheTag in libs/dal/paste.ts', () => {
      const dalSrc = fs.readFileSync(
        path.join(repoRoot, 'libs/dal/paste.ts'),
        'utf8'
      )
      expect(dalSrc).toContain("'use cache'")
      expect(dalSrc).toContain('cacheTag(pasteCacheTag(cuid))')
    })

    it('removes all SCSS files, Stylelint config, tailwind.config.ts, and pruned packages', () => {
      expect(findFilesByExt(repoRoot, '.scss')).toEqual([])
      expect(fs.existsSync(path.join(repoRoot, '.stylelintrc.js'))).toBe(false)
      expect(fs.existsSync(path.join(repoRoot, 'tailwind.config.ts'))).toBe(
        false
      )

      const globalCss = fs.readFileSync(
        path.join(repoRoot, 'styles/global.css'),
        'utf8'
      )
      expect(globalCss).toContain('@theme inline')
      expect(globalCss).toContain('@custom-variant dark')

      const darkModeFiles = [
        'app/(app)/_components/layout/Header.module.css',
        'app/(app)/v/[cuid]/_components/CodePreview.module.css',
        'app/(auth)/layout.module.css'
      ]
      for (const rel of darkModeFiles) {
        const css = fs.readFileSync(path.join(repoRoot, rel), 'utf8')
        expect(css).not.toContain('bg-white')
      }

      const pkg = JSON.parse(
        fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')
      ) as {
        dependencies?: Record<string, string>
        devDependencies?: Record<string, string>
      }
      const allDeps = {
        ...pkg.dependencies,
        ...pkg.devDependencies
      }

      expect(allDeps['babel-plugin-react-compiler']).toBeDefined()
      expect(allDeps['tailwindcss']).toMatch(/^\^?4\./)
      expect(allDeps['@tailwindcss/postcss']).toMatch(/^\^?4\./)

      const removedPackages = [
        'ahooks',
        'dayjs',
        'sass',
        'stylelint',
        'stylelint-config-html',
        'stylelint-config-recess-order',
        'stylelint-config-standard',
        'stylelint-declaration-block-no-ignored-properties',
        'stylelint-order',
        'stylelint-scss',
        'postcss-scss',
        'postcss-html',
        'postcss-import',
        'autoprefixer',
        'tailwindcss-animate',
        '@tailwindcss/typography',
        '@unocss/reset'
      ]
      for (const dep of removedPackages) {
        expect(allDeps[dep]).toBeUndefined()
      }
    })
  })
})
