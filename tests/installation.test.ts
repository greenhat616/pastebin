import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  needsSetup,
  redirectIfSetupRequired,
  resetInstallationCache
} from '@/libs/dal/installation'
import { proxy } from '@/proxy'
import { NextRequest } from 'next/server'

const { findFirst } = vi.hoisted(() => ({ findFirst: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/libs/prisma/client', () => ({
  default: { user: { findFirst } }
}))
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  connection: async () => {}
}))

beforeEach(() => {
  resetInstallationCache()
  findFirst.mockReset().mockResolvedValue(null)
})

describe('first-run navigation in Server Components', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('redirects only until a non-deleted user exists', async () => {
    await expect(redirectIfSetupRequired()).rejects.toMatchObject({
      digest: 'NEXT_REDIRECT;replace;/auth/signup;307;'
    })
    expect(findFirst).toHaveBeenCalledWith({
      where: { deletedAt: null },
      select: { id: true }
    })
    findFirst.mockResolvedValueOnce({ id: 'existing' })
    await expect(redirectIfSetupRequired()).resolves.toBeUndefined()
    expect(findFirst).toHaveBeenCalledTimes(2)
  })

  it('caches only installed state for 60 seconds without extending it on reads', async () => {
    vi.useFakeTimers()
    findFirst.mockResolvedValueOnce({ id: 'existing' })
    await expect(needsSetup()).resolves.toBe(false)
    vi.advanceTimersByTime(59_999)
    await expect(needsSetup()).resolves.toBe(false)
    expect(findFirst).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    await expect(needsSetup()).resolves.toBe(true)
    await expect(needsSetup()).resolves.toBe(true)
    expect(findFirst).toHaveBeenCalledTimes(3)
  })

  it('can invalidate installed state before expiry', async () => {
    findFirst.mockResolvedValueOnce({ id: 'existing' })
    await expect(needsSetup()).resolves.toBe(false)
    resetInstallationCache()
    await expect(needsSetup()).resolves.toBe(true)
    expect(findFirst).toHaveBeenCalledTimes(2)
  })

  it('does not treat database failures as a new installation', async () => {
    findFirst.mockRejectedValueOnce(new Error('unavailable'))
    await expect(redirectIfSetupRequired()).rejects.toThrow('unavailable')
    await expect(needsSetup()).resolves.toBe(true)
    expect(findFirst).toHaveBeenCalledTimes(2)
  })
})

describe('stateless proxy routing', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    '/',
    '/about',
    '/auth/signin',
    '/auth/signup',
    '/dashboard',
    '/admin',
    '/api/auth/sign-up/email',
    '/api/task',
    '/_next/static/main.js',
    '/favicon.ico',
    '/v/abc/raw'
  ])('passes %s through with a stale cookie and no I/O', async (path) => {
    const req = new NextRequest('http://localhost' + path, {
      headers: { cookie: 'better-auth.session_token=stale' }
    })
    expect((await proxy(req)).headers.get('location')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
    expect(findFirst).not.toHaveBeenCalled()
  })

  it('preserves the locale and sign-in callback before Node checks setup', async () => {
    const res = await proxy(new NextRequest('http://localhost/zh-CN/dashboard'))
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe(
      'http://localhost/auth/signin?callbackUrl=%2Fdashboard'
    )
    expect(res.cookies.get('NEXT_LOCALE')?.value).toBe('zh-CN')
    expect(fetch).not.toHaveBeenCalled()
    expect(findFirst).not.toHaveBeenCalled()
  })

  it('does not redirect a POST to a signup form', async () => {
    const req = new NextRequest('http://localhost/', { method: 'POST' })
    expect((await proxy(req)).headers.get('location')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
    expect(findFirst).not.toHaveBeenCalled()
  })
})
