import { clientRequestHeaders, getClientIp } from '@/libs/request/client-ip'
import { resolveRegion } from '@/libs/weather/region'
import { config, proxy } from '@/proxy'
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server'
import { NextRequest } from 'next/server'
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function resolve(headers: Record<string, string>) {
  return getClientIp(clientRequestHeaders({ headers: new Headers(headers) }))
}

it('checks upstream headers in order and only uses the last appended hop', () => {
  const values: Record<string, string> = {
    'eo-connecting-ip': '192.0.2.1',
    'cf-connecting-ip': '192.0.2.2',
    'x-vercel-forwarded-for': '192.0.2.3',
    'x-real-ip': '192.0.2.4',
    'x-forwarded-for': '192.0.2.123, 192.0.2.5'
  }
  Object.keys(values).forEach((key, i) => {
    expect(resolve(values)).toBe('192.0.2.' + (i + 1))
    values[key] = 'invalid'
  })
  expect(resolve(values)).toBeUndefined()
})

it.each([
  '0.0.0.0',
  '255.255.255.255',
  '::1',
  '2001:db8::1',
  '::ffff:192.0.2.1'
])('accepts a literal address %s', (ip) => {
  expect(resolve({ 'x-real-ip': ip })).toBe(ip)
})

it.each([
  '256.1.2.3',
  '01.2.3.4',
  '127.1',
  '127.0.0.1:3000',
  '2001:::1',
  '[::1]:443',
  'fe80::1%eth0',
  '::ffff:999.1.1.1',
  '::1]/path',
  'localhost',
  '192.0.2.1, 192.0.2.2'
])('rejects malformed IP or a list in a single-address header %s', (value) => {
  expect(resolve({ 'cf-connecting-ip': value })).toBeUndefined()
})

it('ignores foreign CDN headers on Vercel', () => {
  vi.stubEnv('VERCEL', '1')
  expect(
    resolve({
      'cf-connecting-ip': '192.0.2.2',
      'eo-connecting-ip': '192.0.2.3',
      'x-vercel-forwarded-for': '192.0.2.1'
    })
  ).toBe('192.0.2.1')
  expect(
    resolve({ 'x-real-ip': '192.0.2.5', 'cf-connecting-ip': '192.0.2.2' })
  ).toBe('192.0.2.5')
})

it('drops spoofed internal values and ignores generic adapter headers', () => {
  const headers = clientRequestHeaders({
    headers: new Headers({
      'x-pesto-client-ip': '192.0.2.99',
      'x-eo-geo-city': 'Tokyo',
      clientIp: '192.0.2.98',
      geo: '{"city":"London"}'
    })
  })
  expect(headers.has('x-pesto-client-ip')).toBe(false)
  expect(resolveRegion(headers)).toBeUndefined()
})

it('normalizes EdgeOne runtime metadata into request-only weather and IP headers', () => {
  const req = new NextRequest('https://example.org/api/weather', {
    headers: {
      'cf-connecting-ip': '192.0.2.2',
      'x-pesto-client-ip': '192.0.2.3'
    }
  })
  const response = proxy(
    Object.assign(req, {
      eo: {
        clientIp: '2001:db8::1',
        geo: {
          latitude: 22.54,
          longitude: 114.06,
          cityName: '深圳市',
          countryCodeAlpha2: 'cn'
        }
      }
    })
  )
  const forwarded = new Headers()
  for (const key of [
    'x-pesto-client-ip',
    'x-eo-geo-lat',
    'x-eo-geo-lon',
    'x-eo-geo-city',
    'x-eo-geo-country'
  ]) {
    expect(response.headers.has(key)).toBe(false)
    forwarded.set(key, response.headers.get('x-middleware-request-' + key)!)
  }
  expect(getClientIp(forwarded)).toBe('2001:db8::1')
  expect(forwarded.get('x-eo-geo-lat')).toBe('22.54')
  expect(forwarded.get('x-eo-geo-lon')).toBe('114.06')
  expect(forwarded.get('x-eo-geo-city')).toBe(encodeURIComponent('深圳市'))
  expect(forwarded.get('x-eo-geo-country')).toBe('CN')
  expect(resolveRegion(forwarded)?.id).toBe('cn-shenzhen')
})

it('reads the OpenNext adapter format and clears spoofed fields on merge', () => {
  vi.stubGlobal('__eoMiddlewareFetchPatched', true)
  const headers = new Headers({
    clientIp: '192.0.2.1',
    geo: '{"city":"Tokyo","country":"jp","latitude":"91","longitude":"0"}',
    'x-vercel-ip-city': 'Shanghai',
    'cf-ipcity': 'Paris',
    'x-eo-geo-lat': '31.22',
    'x-eo-geo-lon': '121.48',
    'x-pesto-client-ip': '192.0.2.3',
    'cf-connecting-ip': '192.0.2.4'
  })
  const merged = new Headers(headers)
  clientRequestHeaders({ headers }).forEach((value, key) =>
    merged.set(key, value)
  )
  expect(getClientIp(merged)).toBe('192.0.2.1')
  expect(resolveRegion(merged)?.id).toBe('jp-tokyo')
  headers.delete('clientIp')
  headers.set('geo', '{')
  const rejected = clientRequestHeaders({ headers })
  expect(rejected.get('x-pesto-client-ip')).toBe('')
  expect(rejected.get('cf-connecting-ip')).toBe('')
  expect(resolveRegion(rejected)).toBeUndefined()
})

it.each([
  '/api',
  '/api/auth/sign-in/email',
  '/api/admin/a.b',
  '/api/zh-CN/dashboard'
])(
  'forwards %s with sanitized headers and no auth or locale redirect',
  (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true)
    const req = new NextRequest('https://example.org' + url, {
      method: 'POST',
      headers: {
        'x-pesto-client-ip': '192.0.2.99',
        'x-real-ip': '192.0.2.1',
        'x-pesto-admin-view': '1'
      },
      body: 'unchanged'
    })
    const { headers } = proxy(req)
    expect(headers.get('location')).toBeNull()
    expect(headers.get('set-cookie')).toBeNull()
    expect(headers.get('x-middleware-next')).toBe('1')
    expect(headers.get('x-middleware-request-x-pesto-client-ip')).toBe(
      '192.0.2.1'
    )
    expect(headers.has('x-middleware-request-x-pesto-admin-view')).toBe(false)
    expect(req.bodyUsed).toBe(false)
  }
)

it.each([
  '/_next/image',
  '/_vercel/insights',
  '/favicon.ico',
  '/assets/app.css'
])('skips internal and static path %s', (url) => {
  expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false)
})
