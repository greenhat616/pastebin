import { z } from 'zod'
import type { City } from './cities'
import { dailyKey, nextMidnight } from './time'

const condition = z.object({
  text: z.string().min(1).max(80),
  code: z.string().max(8)
})
export const forecastSchema = z.object({
  day: condition,
  night: condition,
  high: z.number(),
  low: z.number(),
  expiresAt: z.number()
})
export type Forecast = z.infer<typeof forecastSchema>
export type Slot = ReturnType<typeof dailyKey>
export interface WeatherCacheStore {
  read(slot: Slot): Promise<Forecast | null>
  claim(slot: Slot): Promise<boolean>
  reserveRequest(): Promise<boolean>
  publish(slot: Slot, value: Forecast): Promise<void>
}

type Load = (
  city: City,
  date: string,
  signal: AbortSignal
) => Promise<Omit<Forecast, 'expiresAt'>>

export function dailyCache(store: WeatherCacheStore, load: Load) {
  const lru = new Map<string, Forecast>()
  const flights = new Map<string, Promise<Forecast | null>>()

  async function getOrFill(city: City, slot: Slot, signal: AbortSignal) {
    const shared = await store.read(slot)
    if (shared) return shared
    signal.throwIfAborted()
    if (!(await store.claim(slot))) {
      // Another instance is filling this slot. Never keep a DB transaction open over HTTP.
      for (const delay of [80, 160, 320, 640, 400]) {
        await new Promise((resolve) => setTimeout(resolve, delay))
        signal.throwIfAborted()
        const hit = await store.read(slot)
        if (hit) return hit
      }
      return null
    }
    signal.throwIfAborted()
    if (!(await store.reserveRequest())) return null
    signal.throwIfAborted()
    const expiresAt = nextMidnight(city.zone, Date.now())
    const data = await load(
      city,
      slot.date,
      AbortSignal.any([signal, AbortSignal.timeout(1500)])
    )
    const value = forecastSchema.parse({ ...data, expiresAt })
    if (value.expiresAt <= Date.now()) return null
    await store.publish(slot, value)
    return value
  }

  return function forecast(city: City, epoch: string, signal: AbortSignal) {
    const slot = dailyKey(city, epoch, Date.now())
    const { key } = slot
    const hit = lru.get(key)
    if (hit && hit.expiresAt > Date.now()) {
      lru.delete(key)
      lru.set(key, hit)
      return Promise.resolve(hit)
    }
    const pending = flights.get(key)
    if (pending) return pending
    const flight = getOrFill(city, slot, signal)
      .then((value) => {
        if (!value || value.expiresAt <= Date.now()) return null
        lru.set(key, value)
        if (lru.size > 512) lru.delete(lru.keys().next().value!)
        return value
      })
      .finally(() => flights.delete(key))
    flights.set(key, flight)
    return flight
  }
}
