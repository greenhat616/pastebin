import { env } from '@/env.mjs'

export function weatherConfig() {
  if (env.WEATHER_ENABLED !== 'true') return null
  const host = env.QWEATHER_API_HOST?.trim()
  const key = env.QWEATHER_API_KEY?.trim()
  if (!host || !/^(?:[a-z0-9-]+\.)+qweatherapi\.com$/i.test(host) || !key)
    return null
  return { host, key, epoch: env.WEATHER_CACHE_EPOCH ?? '1' }
}
