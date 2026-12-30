import { PasteType } from '@/enums/paste'
import { Role } from '@/enums/user'
import { computeExcerpt } from '@/libs/paste-helpers'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockPrisma,
  mockGetCurrentSession,
  mockGetCurrentUserAuthRecord,
  mockRedirect,
  mockRevalidatePath,
  mockRevalidateTag
} = vi.hoisted(() => {
  const prismaObj = {
    $queryRaw: vi.fn().mockResolvedValue([{ role: 1 }]),
    paste: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn()
    },
    contentBlob: { createMany: vi.fn() },
    pasteRevisionFile: { createMany: vi.fn() },
    pasteRevision: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn()
    },
    $transaction: vi.fn()
  }

  prismaObj.$transaction.mockImplementation(async (arg: unknown) =>
    typeof arg === 'function'
      ? (arg as (tx: typeof prismaObj) => Promise<unknown>)(prismaObj)
      : Promise.all(arg as Promise<unknown>[])
  )

  return {
    mockPrisma: prismaObj,
    mockGetCurrentSession: vi.fn(),
    mockGetCurrentUserAuthRecord: vi.fn(),
    mockRedirect: vi.fn((url: string) => {
      const err = new Error(`NEXT_REDIRECT:${url}`) as Error & {
        digest?: string
      }
      err.digest = `NEXT_REDIRECT;replace;${url};307;`
      throw err
    }),
    mockRevalidatePath: vi.fn(),
    mockRevalidateTag: vi.fn()
  }
})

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
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('@/libs/prisma/client', () => ({
  appTable: (name: string) => name,
  default: mockPrisma,
  pasteTable: () => 'pastes'
}))
vi.mock('@/libs/dal/auth', () => ({
  getCurrentSession: mockGetCurrentSession,
  getCurrentUserAuthRecord: mockGetCurrentUserAuthRecord
}))
vi.mock('@/libs/shiki', () => ({
  codeToHTML: vi.fn(async (code: string) => `<pre>${code}</pre>`),
  codeToHTMLWithTransformers: vi.fn(
    async (code: string) => `<pre><code>${code}</code></pre>`
  ),
  tokenizeCodeLines: vi.fn(async (code: string) => {
    if (!code) return []
    return code.split('\n').map((line) => [
      {
        content: line,
        lightColor: '#24292E',
        darkColor: '#D8DEE9'
      }
    ])
  })
}))
vi.mock('next/navigation', () => ({
  redirect: mockRedirect
}))
vi.mock('next/cache', () => ({
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
  revalidateTag: mockRevalidateTag,
  revalidatePath: mockRevalidatePath
}))
vi.mock('next-intl/server', () => ({
  getTranslations: vi.fn(async () => {
    const t = (key: string) => key
    t.has = () => false
    return t
  })
}))

import {
  searchExtraFilenamesAction,
  commitPasteRevisionAction,
  createGistAction,
  getRevisionDiffTokensAction,
  revertPasteRevisionAction,
  submitPasteNormalAction,
  upgradePasteToGistAction
} from '@/actions/paste'
import { getUserVisibleSnippets } from '@/libs/dal/paste'

const ACTIVE_USER = {
  id: 'user-1',
  email: 'alice@example.com',
  name: 'Alice',
  avatar: null,
  website: null,
  bio: null,
  role: Role.User,
  isSuspend: false,
  deletedAt: null
}

describe('Gist & Snippet Metadata Server Actions and DAL', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetCurrentSession.mockResolvedValue({
      session: { id: 'sess-1', createdAt: new Date() },
      user: { id: ACTIVE_USER.id, email: ACTIVE_USER.email }
    })
    mockGetCurrentUserAuthRecord.mockResolvedValue(ACTIVE_USER)
  })

  it('computeExcerpt extracts first non-empty line truncated to 120 chars', () => {
    expect(computeExcerpt('\n   \n  const answer = 42  \nsecond line')).toBe(
      'const answer = 42'
    )
    const longLine = 'a'.repeat(160)
    expect(computeExcerpt(longLine)).toHaveLength(120)
    expect(computeExcerpt('   \n  ')).toBeNull()
  })

  it('submitPasteNormalAction persists optional title, description, and computed excerpt', async () => {
    mockGetCurrentSession.mockResolvedValue(null)
    mockPrisma.paste.create.mockResolvedValue({ id: 'paste_norm_1' })

    const res = await submitPasteNormalAction({
      poster: 'Guest',
      title: '  Nginx Proxy  ',
      description: '  Reverse proxy rules  ',
      syntax: 'nginx',
      expiration: 1800,
      content: '\n  server {\n    listen 80;\n  }',
      redirect: false
    })

    expect(res?.data).toEqual({ id: 'paste_norm_1' })
    expect(mockPrisma.paste.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: 'Nginx Proxy',
          description: 'Reverse proxy rules',
          excerpt: 'server {',
          type: PasteType.Normal,
          currentVersion: 1,
          userId: null
        })
      })
    )
  })

  it('createGistAction requires authentication and creates Paste + initial PasteRevision v1 in transaction', async () => {
    mockGetCurrentSession.mockResolvedValueOnce(null)
    const unauth = await createGistAction({
      title: 'My Gist',
      syntax: 'typescript',
      expiration: -1,
      content: 'export const x = 1',
      redirect: false
    })
    expect(unauth?.serverError?.code).toBe('UNAUTHORIZED')

    mockPrisma.paste.create.mockResolvedValue({ id: 'gist_1' })
    mockPrisma.pasteRevision.create.mockResolvedValue({ id: 'rev_1' })

    const res = await createGistAction({
      title: 'Cache Guard',
      description: 'Real-time TTL check',
      syntax: 'typescript',
      expiration: -1,
      content: 'export function guard() { return true }',
      commitMessage: '',
      redirect: false
    })

    expect(res?.data).toEqual({ id: 'gist_1' })
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1)
    expect(mockPrisma.paste.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: 'Cache Guard',
          description: 'Real-time TTL check',
          excerpt: 'export function guard() { return true }',
          type: PasteType.Gist,
          currentVersion: 1,
          userId: 'user-1',
          poster: 'Alice'
        })
      })
    )
    expect(mockPrisma.pasteRevision.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          pasteId: 'gist_1',
          version: 1,
          message: 'Initial commit',
          shortHash: expect.stringMatching(/^[a-f0-9]{6}$/)
        })
      })
    )
  })

  it('commitPasteRevisionAction enforces ownership, increments version, and invalidates paste cache', async () => {
    mockPrisma.paste.findFirst.mockResolvedValueOnce({
      id: 'gist_1',
      userId: 'other-user',
      title: 'Foreign',
      description: null,
      syntax: 'typescript',
      content: [],
      currentVersion: 1
    })

    const denied = await commitPasteRevisionAction({
      pasteId: 'gist_1',
      title: 'Hijack',
      syntax: 'typescript',
      content: 'hacked'
    })
    expect(denied?.serverError?.code).toBe('NOT_FOUND')
    expect(mockRevalidateTag).not.toHaveBeenCalled()

    mockPrisma.paste.findFirst.mockResolvedValueOnce({
      id: 'gist_1',
      userId: 'user-1',
      title: 'Cache Guard',
      description: 'v1 desc',
      syntax: 'typescript',
      content: [
        {
          type: PasteType.Gist,
          syntax: 'typescript',
          filename: '',
          content: 'const v = 1'
        }
      ],
      currentVersion: 1
    })
    mockPrisma.pasteRevision.findMany.mockResolvedValueOnce([{ version: 1 }])
    mockPrisma.paste.update.mockResolvedValueOnce({ id: 'gist_1' })
    mockPrisma.pasteRevision.create.mockResolvedValueOnce({ id: 'rev_2' })

    const ok = await commitPasteRevisionAction({
      pasteId: 'gist_1',
      title: 'Cache Guard v2',
      description: 'updated',
      syntax: 'typescript',
      content: 'const v = 2',
      commitMessage: 'feat: bump to v2'
    })

    expect(ok?.data).toEqual({
      id: 'gist_1',
      version: 2,
      shortHash: expect.stringMatching(/^[a-f0-9]{6}$/)
    })
    expect(mockPrisma.paste.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'gist_1',
          userId: 'user-1',
          deletedAt: null,
          OR: expect.any(Array)
        }),
        data: expect.objectContaining({
          type: PasteType.Gist,
          currentVersion: 2,
          title: 'Cache Guard v2',
          excerpt: 'const v = 2'
        })
      })
    )
    expect(mockRevalidateTag).toHaveBeenCalledWith('paste-gist_1', {
      expire: 0
    })
  })

  it('revertPasteRevisionAction creates non-destructive v+1 revision and invalidates cache', async () => {
    mockPrisma.paste.findFirst.mockResolvedValueOnce({
      id: 'gist_1',
      userId: 'user-1',
      currentVersion: 3
    })
    mockPrisma.pasteRevision.findFirst
      .mockResolvedValueOnce({
        id: 'rev_1',
        pasteId: 'gist_1',
        version: 1,
        shortHash: 'abc123',
        title: 'Initial Title',
        description: 'Initial Desc',
        syntax: 'typescript',
        content: [
          {
            type: PasteType.Gist,
            syntax: 'typescript',
            filename: '',
            content: 'const v = 1'
          }
        ]
      })
      .mockResolvedValueOnce({ version: 3 })

    mockPrisma.paste.update.mockResolvedValueOnce({ id: 'gist_1' })
    mockPrisma.pasteRevision.create.mockResolvedValueOnce({ id: 'rev_4' })

    const res = await revertPasteRevisionAction({
      pasteId: 'gist_1',
      targetVersion: 1
    })

    expect(res?.data).toEqual({
      id: 'gist_1',
      version: 4,
      shortHash: expect.stringMatching(/^[a-f0-9]{6}$/)
    })
    expect(mockPrisma.pasteRevision.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          pasteId: 'gist_1',
          version: 4,
          message: 'Revert to v1 (abc123)',
          title: 'Initial Title'
        })
      })
    )
    expect(mockRevalidateTag).toHaveBeenCalledWith('paste-gist_1', {
      expire: 0
    })
  })

  it('upgradePasteToGistAction converts Normal paste to Gist with baseline v1 revision', async () => {
    mockPrisma.paste.findFirst.mockResolvedValueOnce({
      id: 'norm_1',
      userId: 'user-1',
      title: '',
      description: null,
      syntax: 'python',
      content: [
        {
          type: PasteType.Normal,
          syntax: 'python',
          filename: '',
          content: 'print("hello")'
        }
      ],
      currentVersion: 1
    })
    mockPrisma.pasteRevision.findFirst.mockResolvedValueOnce(null)
    mockPrisma.paste.update.mockResolvedValueOnce({ id: 'norm_1' })
    mockPrisma.pasteRevision.create.mockResolvedValueOnce({ id: 'rev_1' })

    const res = await upgradePasteToGistAction({ pasteId: 'norm_1' })
    expect(res?.data).toEqual({
      id: 'norm_1',
      type: PasteType.Gist,
      currentVersion: 1
    })
    expect(mockPrisma.pasteRevision.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          pasteId: 'norm_1',
          version: 1,
          message: 'Initial commit'
        })
      })
    )
    expect(mockRevalidateTag).toHaveBeenCalledWith('paste-norm_1', {
      expire: 0
    })
  })

  it('scopes overflow searches to the authenticated owner and treats filenames literally', async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: 'hit' }])
    const res = await searchExtraFilenamesAction({ query: 'test_%.ts' })
    expect(res?.data).toEqual(['hit'])
    expect(mockPrisma.$queryRaw).toHaveBeenCalledWith(
      expect.any(Array),
      'pastes',
      'user-1',
      expect.any(Date),
      'test_%.ts'
    )
    expect(mockPrisma.$queryRaw.mock.calls[0][0].join('?')).not.toMatch(
      /content/i
    )
    expect(mockPrisma.$queryRaw.mock.calls[0][0].join('?')).toContain(
      'idx>3 AND strpos'
    )
  })
  it('projects only the count and first three filenames alongside dashboard metadata', async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([])
    await getUserVisibleSnippets('user-1')
    const sql = mockPrisma.$queryRaw.mock.calls[0][0].join('?')
    expect(sql).toContain('cardinality(filenames)')
    expect(sql).toContain('filenames[1:3]')
    expect(sql).not.toMatch(/SELECT \*|content/i)
  })
  it('persists all files on create, commit and revert, with identical revision snapshots', async () => {
    const files = ['a.ts', 'b.ts'].map((filename, i) => ({
      id: 'f' + i,
      filename,
      type: PasteType.Gist as const,
      syntax: 'typescript',
      content: 'code' + i
    }))
    mockPrisma.paste.create.mockResolvedValue({ id: 'multi' })
    await createGistAction({ files, redirect: false })
    expect(mockPrisma.paste.create.mock.calls[0][0].data.filenames).toEqual([
      'a.ts',
      'b.ts'
    ])
    const existing = {
      id: 'multi',
      userId: 'user-1',
      currentVersion: 1,
      content: files
    }
    mockPrisma.paste.findFirst.mockResolvedValue(existing)
    mockPrisma.pasteRevision.findMany.mockResolvedValue([{ version: 1 }])
    const changed = [files[1], { ...files[0], filename: 'renamed.ts' }]
    await commitPasteRevisionAction({ pasteId: 'multi', files: changed })
    expect(mockPrisma.paste.update.mock.calls[0][0].data).toMatchObject({
      filenames: ['b.ts', 'renamed.ts'],
      excerpt: 'code1'
    })
    mockPrisma.pasteRevision.findFirst
      .mockResolvedValueOnce({
        ...existing,
        syntax: 'typescript',
        version: 1,
        title: 'old',
        shortHash: 'abcdef'
      })
      .mockResolvedValueOnce({ version: 2 })
    await revertPasteRevisionAction({ pasteId: 'multi', targetVersion: 1 })
    expect(mockPrisma.paste.update.mock.calls[1][0].data.filenames).toEqual([
      'a.ts',
      'b.ts'
    ])
    expect(
      mockPrisma.pasteRevisionFile.createMany.mock.calls.map(([x]) =>
        x.data.map((entry: { filename: string }) => entry.filename)
      )
    ).toEqual([
      ['a.ts', 'b.ts'],
      ['b.ts', 'renamed.ts'],
      ['a.ts', 'b.ts']
    ])
  })

  it('getRevisionDiffTokensAction enforces visiblePasteWhere() and returns dual-theme per-side tokens', async () => {
    // Deleted or expired paste -> NOT_FOUND
    mockPrisma.paste.findFirst.mockResolvedValueOnce(null)
    const missing = await getRevisionDiffTokensAction({
      pasteId: 'expired_paste',
      version: 2
    })
    expect(missing?.serverError?.code).toBe('NOT_FOUND')
    expect(mockPrisma.paste.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'expired_paste',
          deletedAt: null,
          OR: [{ expiredAt: null }, { expiredAt: { gt: expect.any(Date) } }]
        })
      })
    )

    // Visible paste, missing revision -> NOT_FOUND
    mockPrisma.paste.findFirst.mockResolvedValueOnce({ id: 'gist_1' })
    mockPrisma.pasteRevision.findMany.mockResolvedValueOnce([
      { version: 1, content: [] }
    ])
    const badVer = await getRevisionDiffTokensAction({
      pasteId: 'gist_1',
      version: 2
    })
    expect(badVer?.serverError?.code).toBe('NOT_FOUND')

    // Visible paste, valid revision v2 vs v1 -> tokenizes modified/added files only
    mockPrisma.paste.findFirst.mockResolvedValueOnce({ id: 'gist_1' })
    mockPrisma.pasteRevision.findMany.mockResolvedValueOnce([
      {
        version: 2,
        content: [
          {
            id: 'f1',
            type: PasteType.Gist,
            filename: 'app.ts',
            syntax: 'typescript',
            content: 'const x = 2'
          },
          {
            id: 'f2',
            type: PasteType.Gist,
            filename: 'unchanged.ts',
            syntax: 'typescript',
            content: 'same'
          }
        ]
      },
      {
        version: 1,
        content: [
          {
            id: 'f1',
            type: PasteType.Gist,
            filename: 'app.ts',
            syntax: 'typescript',
            content: 'const x = 1'
          },
          {
            id: 'f2',
            type: PasteType.Gist,
            filename: 'unchanged.ts',
            syntax: 'typescript',
            content: 'same'
          }
        ]
      }
    ])

    const ok = await getRevisionDiffTokensAction({
      pasteId: 'gist_1',
      version: 2
    })
    expect(ok?.data?.version).toBe(2)
    expect(Object.keys(ok?.data?.files ?? {})).toEqual(['id:f1'])
    expect(ok?.data?.files['id:f1']).toEqual({
      oldLines: [
        [
          {
            content: 'const x = 1',
            lightColor: '#24292E',
            darkColor: '#D8DEE9'
          }
        ]
      ],
      newLines: [
        [
          {
            content: 'const x = 2',
            lightColor: '#24292E',
            darkColor: '#D8DEE9'
          }
        ]
      ]
    })
  })
})

vi.mock('@/libs/dal/settings', () => ({
  getSiteSettings: async () => ({
    mail: { value: { verification: 'optional' } },
    captcha: { version: 1, value: { actions: {} } }
  })
}))
