import { z } from 'zod'
import { dailyCache } from './cache'
import { weatherConfig } from './config'
import { postgresStore } from './postgres'
import { localDay } from './time'

const period = z.object({
  condition: z.object({ text: z.string(), code: z.string() })
})
const temperature = z.object({ value: z.number(), unit: z.literal('°C') })
const daily = z.object({
  daytime: period.extend({ forecastStartTime: z.string() }),
  nighttime: period,
  temperatureMax: temperature,
  temperatureMin: temperature
})

export const forecast = dailyCache(
  postgresStore,
  async (city, date, signal) => {
    const config = weatherConfig()
    if (!config) throw new Error('Weather disabled')
    const url = `https://${config.host}/weather/v1/daily/${city.lat}/${city.lon}?days=1&localTime=true&lang=zh`
    const res = await fetch(url, {
      headers: { 'X-QW-Api-Key': config.key },
      signal,
      cache: 'no-store',
      redirect: 'error'
    })
    if (!res.ok) throw new Error('Forecast unavailable')
    const day = daily.parse((await res.json()).days[0])
    if (localDay(city.zone, Date.parse(day.daytime.forecastStartTime)) !== date)
      throw new Error('Forecast date mismatch')
    return {
      day: day.daytime.condition,
      night: day.nighttime.condition,
      high: Math.round(day.temperatureMax.value),
      low: Math.round(day.temperatureMin.value)
    }
  }
)
