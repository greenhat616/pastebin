import { cities, normalize, type City } from './cities'

export type RegionResolver = (headers: Headers) => City | undefined

const radians = (n: number) => (n * Math.PI) / 180
function nearest(lat: number, lon: number) {
  let result: City | undefined
  let best = 120
  for (const city of cities) {
    const a =
      Math.sin(radians(city.lat - lat) / 2) ** 2 +
      Math.cos(radians(lat)) *
        Math.cos(radians(city.lat)) *
        Math.sin(radians(city.lon - lon) / 2) ** 2
    const km = 12742 * Math.asin(Math.sqrt(a))
    if (km <= best) {
      result = city
      best = km
    }
  }
  return result
}

function edge(
  latitude: string,
  longitude: string,
  cityName: string,
  countryCode: string
): RegionResolver {
  return (headers) => {
    const lat = headers.get(latitude)?.trim()
    const lon = headers.get(longitude)?.trim()
    if (lat && lon && Math.abs(+lat) <= 90 && Math.abs(+lon) <= 180) {
      const city = nearest(+lat, +lon)
      if (city) return city
    }
    const raw = headers.get(cityName)
    if (!raw) return
    const country = headers.get(countryCode)?.toLowerCase()
    try {
      const name = normalize(
        decodeURIComponent(raw.replaceAll('+', ' '))
      ).replace(/(市|city|shi)$/, '')
      if (!name) return
      return cities.find(
        (c) =>
          (!country || c.id.startsWith(country + '-')) &&
          [c.zh, c.en, ...c.aliases].some((alias) => normalize(alias) === name)
      )
    } catch {
      return
    }
  }
}

const providers = [
  edge(
    'x-vercel-ip-latitude',
    'x-vercel-ip-longitude',
    'x-vercel-ip-city',
    'x-vercel-ip-country'
  ),
  edge('x-eo-geo-lat', 'x-eo-geo-lon', 'x-eo-geo-city', 'x-eo-geo-country'),
  edge('cf-iplatitude', 'cf-iplongitude', 'cf-ipcity', 'cf-ipcountry')
]

export function resolveRegion(
  headers: Headers,
  resolvers: RegionResolver[] = providers
) {
  for (const resolve of resolvers) {
    const city = resolve(headers)
    if (city) return city
  }
}
