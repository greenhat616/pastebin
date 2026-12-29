import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { cacheLife, cacheTag } from 'next/cache'
import {
  clearLocalSiteSettingsCache,
  getPublicDisplay,
  getSiteSettings,
  readSettingFromPrimary
} from '@/libs/dal/settings'
import { displaySchema } from '@/libs/settings/schema'

const db = vi.hoisted(() => ({
  findMany: vi.fn(),
  findUniqueOrThrow: vi.fn()
}))
vi.mock('server-only', () => ({}))
vi.mock('@/libs/prisma/client', () => ({ default: { siteSetting: db } }))
vi.mock('next/cache', () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  io: vi.fn()
}))

function rows() {
  const base = { version: 1, updatedAt: new Date(), schemaVersion: 1 }
  return [
    {
      ...base,
      key: 'display',
      value: { blogUrl: 'https://example.org/blog', hitokotoEnabled: true }
    },
    {
      ...base,
      key: 'mail',
      value: {
        enabled: false,
        passwordReset: false,
        verification: 'off',
        requiredSince: null,
        graceUntil: null,
        limits: { resetPerAddressHour: 3, verifyPerDay: 5 }
      }
    },
    {
      ...base,
      key: 'captcha',
      value: {
        exemptAdmin: [],
        exemptVerified: [],
        actions: {
          login_password: false,
          signup_password: false,
          signup_passkey: false,
          reset_request: false,
          reset_complete: false,
          verify_resend: false,
          snippet_guest: false,
          snippet_member: false,
          gist_create: false,
          gist_revision: false,
          comment_create: false,
          comment_reply: false,
          comment_edit: false
        }
      }
    }
  ]
}

describe('site settings', () => {
  beforeEach(() => {
    clearLocalSiteSettingsCache()
    vi.resetAllMocks()
    db.findMany.mockImplementation(async () => rows())
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.useRealTimers()
    clearLocalSiteSettingsCache()
  })

  it('coalesces 50 cold reads and adds no settings queries on warm layout and about reads', async () => {
    vi.useFakeTimers()
    const results = await Promise.all(
      Array.from({ length: 50 }, () => getSiteSettings())
    )
    expect(new Set(results).size).toBe(1)
    expect(results[0].etag).toBe('m1:c1:d1')
    expect(cacheTag).toHaveBeenCalledWith('site-settings')
    expect(cacheLife).toHaveBeenCalledWith({
      stale: 60,
      revalidate: 60,
      expire: 300
    })
    vi.advanceTimersByTime(59999)
    for (let n = 0; n < 100; n++) {
      expect((await getPublicDisplay()).blogUrl).toBe(
        'https://example.org/blog'
      )
    }
    expect(db.findMany).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    await getSiteSettings()
    expect(db.findMany).toHaveBeenCalledTimes(2)
    db.findUniqueOrThrow.mockResolvedValue({ ...rows()[0], version: 2 })
    expect((await readSettingFromPrimary('display')).version).toBe(2)
    expect((await getSiteSettings()).display.version).toBe(1)
  })

  it('discards an older in-flight load on invalidation', async () => {
    const deferred = Promise.withResolvers<ReturnType<typeof rows>>()
    db.findMany.mockReturnValueOnce(deferred.promise)
    const first = getSiteSettings()
    await Promise.resolve()
    clearLocalSiteSettingsCache()
    const fresh = await getSiteSettings()
    deferred.resolve(rows())
    await first
    expect(await getSiteSettings()).toBe(fresh)
    expect(db.findMany).toHaveBeenCalledTimes(2)
  })

  it('never caches query errors, incomplete snapshots, unknown keys or invalid fields', async () => {
    const valid = rows()
    db.findMany
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(valid.slice(1))
      .mockResolvedValueOnce([...valid, { ...valid[0], key: 'extra' }])
      .mockResolvedValueOnce([
        { ...valid[0], value: { ...valid[0].value, unknown: true } },
        ...valid.slice(1)
      ])
      .mockResolvedValueOnce([
        { ...valid[0], schemaVersion: 2 },
        ...valid.slice(1)
      ])
    for (let i = 0; i < 5; i++)
      await expect(getSiteSettings()).rejects.toThrow()
    expect((await getSiteSettings()).display.version).toBe(1)
    expect(db.findMany).toHaveBeenCalledTimes(6)
  })

  it('keeps explicit empty Env disabled, even when DB display allows quotes', async () => {
    vi.stubEnv('HITOKOTO_API_URL', '')
    vi.stubEnv('NEXT_PUBLIC_HITOKOTO_API_URL', 'https://quotes.example.org')
    vi.stubEnv('BLOG_URL', 'https://fallback.example.org')
    db.findMany.mockResolvedValueOnce([])
    expect(await getPublicDisplay()).toEqual({
      blogUrl: 'https://fallback.example.org',
      hitokotoApiUrl: null
    })
    expect(await getPublicDisplay()).toEqual({
      blogUrl: 'https://example.org/blog',
      hitokotoApiUrl: null
    })
    clearLocalSiteSettingsCache()
    vi.stubEnv('HITOKOTO_API_URL', 'https://quotes.example.org')
    db.findMany.mockResolvedValueOnce([
      { ...rows()[0], value: { blogUrl: null, hitokotoEnabled: false } },
      ...rows().slice(1)
    ])
    expect(await getPublicDisplay()).toEqual({
      blogUrl: 'https://fallback.example.org',
      hitokotoApiUrl: null
    })
  })

  it.each([
    'http://example.org',
    'javascript:alert(1)',
    'https://user@example.org',
    'https:///evil',
    'https://%',
    'https://[bad',
    'https://@example.org',
    '//example.org',
    'https://bad host'
  ])('rejects unsafe overrides: %s', (blogUrl) => {
    expect(
      displaySchema.safeParse({ blogUrl, hitokotoEnabled: true }).success
    ).toBe(false)
  })
})
