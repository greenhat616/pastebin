import 'server-only'
import db, { appTable } from '@/libs/prisma/client'
import { forecastSchema, type WeatherCacheStore } from './cache'

export const postgresStore: WeatherCacheStore = {
  async read({ cityId, key }) {
    const row = await db.weatherDailyCache.findUnique({ where: { cityId } })
    if (
      !row ||
      row.cacheKey !== key ||
      +row.expiresAt <= Date.now() ||
      !row.forecast
    )
      return null
    return forecastSchema.parse(row.forecast)
  },
  async claim({ cityId, key }) {
    // Bounded storage, one replaceable slot per city. A failed fetch backs off for 5s.
    return (
      (await db.$executeRaw`
    INSERT INTO ${appTable('weather_daily_cache')} AS w (city_id, cache_key, expires_at)
    VALUES (${cityId}, ${key}, now() + interval '5 seconds')
    ON CONFLICT (city_id) DO UPDATE
    SET cache_key=excluded.cache_key, forecast=NULL, expires_at=excluded.expires_at
    WHERE w.expires_at <= now() OR w.cache_key <> excluded.cache_key
  `) === 1
    )
  },
  async reserveRequest() {
    // Commit before HTTP, counting failed attempts too. Never reset on epoch change.
    return (
      (await db.$executeRaw`
   INSERT INTO ${appTable('weather_monthly_usage')} AS m (month, requests)
   VALUES (to_char(now() AT TIME ZONE 'Asia/Shanghai','YYYY-MM'),1)
   ON CONFLICT (month) DO UPDATE SET requests=m.requests+1 WHERE m.requests<45000
  `) === 1
    )
  },
  async publish({ cityId, key }, forecast) {
    await db.weatherDailyCache.updateMany({
      where: { cityId, cacheKey: key },
      data: { forecast, expiresAt: new Date(forecast.expiresAt) }
    })
  }
}
