import { beforeEach, describe, expect, it, vi } from 'vitest'
import { proxy } from '@/proxy'
import { NextRequest } from 'next/server'

const { findFirst } = vi.hoisted(() => ({ findFirst: vi.fn() }))
vi.mock('@/libs/prisma/client', () => ({
  default: { user: { findFirst } }
}))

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
