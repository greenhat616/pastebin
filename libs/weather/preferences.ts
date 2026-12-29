export type Preference = { enabled: boolean; cityId: string | null }
export type WeatherAccount = { userId: string; preference: Preference }

export function preference(value: unknown): Preference | null {
  if (
    !value ||
    typeof value !== 'object' ||
    !('enabled' in value) ||
    typeof value.enabled !== 'boolean' ||
    !('cityId' in value)
  )
    return null
  const { cityId } = value
  if (
    cityId !== null &&
    (typeof cityId !== 'string' || !/^[a-z-]{3,48}$/.test(cityId))
  )
    return null
  return { enabled: value.enabled, cityId }
}

export function weatherAccount(userId: string, extra: unknown): WeatherAccount {
  const saved =
    extra && typeof extra === 'object' && 'weather' in extra
      ? preference(extra.weather)
      : null
  return { userId, preference: saved ?? { enabled: true, cityId: null } }
}
