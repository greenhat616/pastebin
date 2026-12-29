import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/installation/route'
import { proxy } from '@/proxy'
import { NextRequest } from 'next/server'

const { findFirst } = vi.hoisted(() => ({ findFirst: vi.fn() }))
vi.mock('@/libs/prisma/client', () => ({
  default: { user: { findFirst } }
}))
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  connection: async () => {}
}))

describe('standalone proxy installation check', () => {
  beforeEach(() => {
    vi.stubEnv('PESTO_INSTALLATION_PROVIDER', 'http')
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://pesto.example')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('uses an uncached Node endpoint without forwarding request headers', async () => {
    const fetchStatus = vi.fn(GET)
    vi.stubGlobal('fetch', fetchStatus)
    const req = new NextRequest('https://preview.example/en/admin', {
      headers: { host: 'untrusted.example', cookie: 'private=value' }
    })
    findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'existing' })
      .mockResolvedValueOnce(null)
    const setup = await proxy(req)
    expect(fetchStatus).toHaveBeenCalledWith(
      new URL('https://pesto.example/api/installation'),
      { cache: 'no-store', redirect: 'error' }
    )
    expect(setup.status).toBe(307)
    expect(setup.cookies.get('NEXT_LOCALE')?.value).toBe('en')
    expect(setup.headers.get('location')).toContain('/auth/signup')
    expect(
      (await fetchStatus.mock.results[0].value).headers.get('cache-control')
    ).toContain('no-store')
    const installed = await proxy(req)
    expect(installed.headers.get('location')).toContain('/auth/signin')
    const reopened = await proxy(req)
    expect(reopened.headers.get('location')).toContain('/auth/signup')
    expect(fetchStatus).toHaveBeenCalledTimes(3)
  })

  it('fails closed on errors or unexpected payloads', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(true, { status: 500 }))
        .mockResolvedValueOnce(Response.json('true'))
    )
    const req = new NextRequest('https://pesto.example/')
    await expect(proxy(req)).rejects.toThrow('Installation check failed')
    await expect(proxy(req)).rejects.toThrow('Invalid installation status')
  })
})

describe('first-run navigation', () => {
  beforeEach(() => {
    findFirst.mockReset().mockResolvedValue(null)
  })

  it('redirects only when there are no non-deleted users, preserving locale', async () => {
    const req = new NextRequest('http://localhost/zh-CN/dashboard')
    const res = await proxy(req)
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe('http://localhost/auth/signup')
    expect(res.cookies.get('NEXT_LOCALE')?.value).toBe('zh-CN')
    expect(res.headers.get('Cache-Control')).toContain('no-store')
    expect(findFirst).toHaveBeenCalledWith({
      where: { deletedAt: null },
      select: { id: true }
    })
    findFirst.mockResolvedValue({ id: 'existing' })
    const home = await proxy(new NextRequest('http://localhost/'))
    expect(home.headers.get('location')).toBeNull()
  })

  it('does not treat database failures as a new installation', async () => {
    findFirst.mockRejectedValueOnce(new Error('unavailable'))
    await expect(proxy(new NextRequest('http://localhost/'))).rejects.toThrow(
      'unavailable'
    )
  })

  it.each([
    '/auth/signup',
    '/api/auth/sign-up/email',
    '/api/task',
    '/_next/static/main.js',
    '/favicon.ico',
    '/v/abc/raw'
  ])('keeps %s reachable even with a stale cookie', async (path) => {
    const req = new NextRequest('http://localhost' + path, {
      headers: { cookie: 'better-auth.session_token=stale' }
    })
    expect((await proxy(req)).headers.get('location')).toBeNull()
    expect(findFirst).not.toHaveBeenCalled()
  })

  it('does not redirect a POST to a signup form', async () => {
    const req = new NextRequest('http://localhost/', { method: 'POST' })
    expect((await proxy(req)).headers.get('location')).toBeNull()
    expect(findFirst).not.toHaveBeenCalled()
  })
})
