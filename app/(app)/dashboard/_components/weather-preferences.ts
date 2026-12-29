'use client'

import { saveWeather } from '@/actions/weather'
import { cityById } from '@/libs/weather/cities'
import {
  preference,
  type Preference,
  type WeatherAccount
} from '@/libs/weather/preferences'
import { useSyncExternalStore } from 'react'

export type Choice = Preference & { device: boolean }
const key = (id: string) => 'pesto.weather.' + id
function subscribe(update: () => void) {
  window.addEventListener('storage', update)
  window.addEventListener('pesto:weather', update)
  return () => {
    window.removeEventListener('storage', update)
    window.removeEventListener('pesto:weather', update)
  }
}

function read(id: string) {
  try {
    return localStorage.getItem(key(id))
  } catch {
    return null
  }
}

function parse(raw: string | null) {
  try {
    return (raw && preference(JSON.parse(raw))) || null
  } catch {
    return null
  }
}

export function useWeather(account: WeatherAccount) {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(account.userId),
    () => undefined
  )
  if (raw === undefined) return null
  const local = parse(raw)
  const { enabled, cityId } = local ?? account.preference
  return {
    enabled,
    cityId: cityId && cityById(cityId) ? cityId : null,
    device: !!local
  }
}

export async function persist(
  userId: string,
  { device, enabled, cityId }: Choice
) {
  const value = { enabled, cityId }
  if (device) localStorage.setItem(key(userId), JSON.stringify(value))
  else {
    if (!(await saveWeather(value))) throw new Error()
    if (read(userId) !== null) localStorage.removeItem(key(userId))
  }
  window.dispatchEvent(new Event('pesto:weather'))
}
