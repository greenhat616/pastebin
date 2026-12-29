import { afterEach, expect, it, vi } from 'vitest'
import { cityById, cities } from '@/libs/weather/cities'
import { resolveRegion } from '@/libs/weather/region'
import { dailyKey, isDaytime, nextMidnight } from '@/libs/weather/time'
import { dailyCache } from '@/libs/weather/cache'
import { weatherConfig } from '@/libs/weather/config'
import { weatherAccount } from '@/libs/weather/preferences'
import { GET } from '@/app/api/dashboard/weather/route'
import { saveWeather } from '@/actions/weather'

const { env, auth, execute } = vi.hoisted(() => ({
  env: {
    WEATHER_ENABLED: 'true',
    QWEATHER_API_HOST: 'example.xy.qweatherapi.com',
    QWEATHER_API_KEY: crypto.randomUUID()
  },
  auth: vi.fn(async () => ({ session: {}, user: { id: 'viewer' } })),
  execute: vi.fn()
}))
vi.mock('@/env.mjs', () => ({ env }))
vi.mock('next/server', () => ({ connection: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/libs/dal/admin/auth', () => ({ requireActiveSession: auth }))
vi.mock('@/libs/dal/auth', () => ({ getCurrentActiveUser: auth }))
vi.mock('@/libs/prisma/client', () => ({ appTable: (table: string) => table }))
vi.mock('@/libs/dal/write-session', () => ({
  withActiveWriter: (_: unknown, write: (tx: unknown) => unknown) =>
    write({ $executeRaw: execute })
}))
vi.mock('@/libs/weather/postgres', () => ({
  postgresStore: {
    read: async () => null,
    claim: async () => true,
    reserveRequest: async () => true,
    publish: vi.fn()
  }
}))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  vi.useRealTimers()
})

const shanghai = cityById('cn-shanghai')!
const request = () => new Request('https://example.org/api/dashboard/weather')
it('requires explicit opt-in and complete credentials before auth or SQL', async () => {
  const saved = { ...env }
  try {
    for (const change of [
      { WEATHER_ENABLED: 'false' },
      { WEATHER_ENABLED: undefined },
      { QWEATHER_API_HOST: '' },
      { QWEATHER_API_KEY: ' ' }
    ]) {
      Object.assign(env, saved, change)
      expect(weatherConfig()).toBeNull()
      expect((await GET(request())).status).toBe(404)
      expect(await saveWeather({ enabled: true, cityId: null })).toBe(false)
    }
    expect(auth).not.toHaveBeenCalled()
    expect(execute).not.toHaveBeenCalled()
  } finally {
    Object.assign(env, saved)
  }
})
it('offers selection without any location or upstream call', async () => {
  expect(await (await GET(request())).json()).toEqual({ cityId: null })
  expect(
    (await GET(new Request(request().url + '?cityId=unknown'))).status
  ).toBe(400)
})
it('uses the selected city center, a one-day forecast and no forwarded identifiers', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-30T04:00Z'))
  const day = { text: '晴', code: '100' }
  const night = { text: '多云', code: '101' }
  const fetcher = vi.fn(async (url: string, options: RequestInit) => {
    expect(url).toBe(
      'https://example.xy.qweatherapi.com/weather/v1/daily/31.22/121.46?days=1&localTime=true&lang=zh'
    )
    expect(Object.keys(options.headers!)).toEqual(['X-QW-Api-Key'])
    return Response.json({
      days: [
        {
          daytime: {
            forecastStartTime: '2026-12-30T07:00+08:00',
            condition: day
          },
          nighttime: { condition: night },
          temperatureMax: { unit: '°C', value: 14.1 },
          temperatureMin: { unit: '°C', value: 5.9 }
        }
      ]
    })
  })
  vi.stubGlobal('fetch', fetcher)
  const res = await GET(
    new Request(request().url + '?cityId=cn-shanghai', {
      headers: { 'cf-ipcity': 'Tokyo', 'x-forwarded-for': '127.0.0.1' }
    })
  )
  expect(res.status).toBe(200)
  expect(res.headers.get('Cache-Control')).toContain('no-store')
  expect(await res.json()).toEqual({
    cityId: shanghai.id,
    day,
    night,
    high: 14,
    low: 6,
    expiresAt: Date.parse('2026-12-30T16:00Z')
  })
  expect(fetcher).toHaveBeenCalledOnce()
})
it('only writes validated weather fields with jsonb_set under the active user lock', async () => {
  const weather = { enabled: true, cityId: shanghai.id }
  expect(await saveWeather({ ...weather, cityId: 'invalid' })).toBe(false)
  expect(await saveWeather({ ...weather, hasPassword: false })).toBe(true)
  expect(execute).toHaveBeenCalledOnce()
  const [parts, table, body, id] = execute.mock.calls[0]
  expect(parts.join('')).toMatch(/jsonb_set[\s\S]*'\{weather\}'/)
  expect([table, JSON.parse(body), id]).toEqual(['users', weather, 'viewer'])
  expect(weatherAccount(id, { weather, hasPassword: true })).toEqual({
    userId: id,
    preference: weather
  })
})
it('resolves provider priority, coordinates, encoded aliases and country without IP fallback', () => {
  const match = (values: Record<string, string>) =>
    resolveRegion(new Headers(values))?.id
  const edge = {
    'x-eo-geo-city': encodeURIComponent('深圳市'),
    'cf-ipcity': 'Tokyo'
  }
  expect(
    match({
      ...edge,
      'x-vercel-ip-latitude': '31.22',
      'x-vercel-ip-longitude': '121.48'
    })
  ).toBe(shanghai.id)
  expect(match(edge)).toBe('cn-shenzhen')
  expect(match({ 'x-vercel-ip-city': '%Q', 'cf-ipcity': 'Tokyo' })).toBe(
    'jp-tokyo'
  )
  expect(match({ 'cf-ipcity': 'Peking', 'cf-ipcountry': 'CN' })).toBe(
    'cn-beijing'
  )
  expect(match({ 'cf-ipcity': 'London', 'cf-ipcountry': 'CA' })).toBeUndefined()
  expect(
    match({
      'cf-iplatitude': '0',
      'cf-iplongitude': '0',
      'x-forwarded-for': '127.0.0.1'
    })
  ).toBeUndefined()
  expect(new Set(cities.map((c) => c.id)).size).toBe(cities.length)
})
it('uses local dates and exact local midnight across DST changes', () => {
  const now = Date.parse('2026-03-08T16:00:00Z')
  expect(dailyKey(shanghai, '2', now).key).toBe(
    'qw:2:d1:cn-shanghai:2026-03-09'
  )
  expect(nextMidnight('America/New_York', now)).toBe(
    Date.parse('2026-03-09T04:00Z')
  )
  expect(
    nextMidnight('America/New_York', Date.parse('2026-11-01T04:30Z'))
  ).toBe(Date.parse('2026-11-02T05:00Z'))
  expect(
    [6, 7, 18, 19].map((h) => isDaytime(shanghai.zone, now + h * 3600000))
  ).toEqual([false, true, true, false])
})
it('coalesces calls, rotates at midnight and on epoch change, and fails closed on quota exhaustion', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-30T15:59Z'))
  const store = {
    read: vi.fn(async () => null),
    claim: vi.fn(async () => true),
    reserveRequest: vi.fn(async () => true),
    publish: vi.fn()
  }
  const day = { text: '晴', code: '100' }
  const load = vi.fn(async () => ({ day, night: day, high: 14, low: 6 }))
  const get = dailyCache(store, load)
  const run = (epoch = '1') =>
    get(shanghai, epoch, new AbortController().signal)
  await Promise.all([run(), run(), run()])
  await run()
  expect(store.read).toHaveBeenCalledOnce()
  expect(load).toHaveBeenCalledOnce()
  await run('2')
  expect(load).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(60000)
  store.reserveRequest.mockResolvedValue(false)
  expect(await run('2')).toBeNull()
  expect(load).toHaveBeenCalledTimes(2)
})
