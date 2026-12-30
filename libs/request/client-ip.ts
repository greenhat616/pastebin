const internalIp = 'x-pesto-client-ip'
const upstreamIps = [
  'eo-connecting-ip',
  'cf-connecting-ip',
  'x-vercel-forwarded-for',
  'x-real-ip',
  'x-forwarded-for'
]
export const ipAddressHeaders = [internalIp, ...upstreamIps]
export const geoHeaders = {
  vercel: [
    'x-vercel-ip-latitude',
    'x-vercel-ip-longitude',
    'x-vercel-ip-city',
    'x-vercel-ip-country'
  ],
  edgeOne: [
    'x-eo-geo-lat',
    'x-eo-geo-lon',
    'x-eo-geo-city',
    'x-eo-geo-country'
  ],
  cloudflare: ['cf-iplatitude', 'cf-iplongitude', 'cf-ipcity', 'cf-ipcountry']
} as const

type EdgeGeo = {
  latitude?: number | string
  longitude?: number | string
  cityName?: string
  countryCodeAlpha2?: string
  city?: string
  country?: string
}
type EdgeRequest = {
  headers: Headers
  eo?: { clientIp?: string; geo?: EdgeGeo }
}

function validIp(value: unknown) {
  if (typeof value !== 'string') return
  const ip = value.trim()
  if (!ip || ip.length > 45 || !/^[\da-f:.]+$/i.test(ip)) return
  if (!ip.includes(':')) {
    const parts = ip.split('.')
    if (
      parts.length === 4 &&
      parts.every(
        (part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255
      )
    )
      return ip
    return
  }
  // The Web URL parser validates IPv6, including compressed and mapped forms.
  try {
    new URL('http://[' + ip + ']/')
    return ip
  } catch {
    return
  }
}

/** Read only the value installed at the request boundary. */
export function getClientIp(headers: Headers) {
  return validIp(headers.get(internalIp))
}

function coordinate(value: unknown) {
  if (typeof value === 'number') return value
  if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim()))
    return Number(value)
  return NaN
}

function setGeo(headers: Headers, geo: EdgeGeo) {
  const [lat, lon, city, country] = geoHeaders.edgeOne
  const latitude = coordinate(geo.latitude)
  const longitude = coordinate(geo.longitude)
  if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
    headers.set(lat, String(latitude))
    headers.set(lon, String(longitude))
  }
  const name = geo.cityName ?? geo.city
  const code = geo.countryCodeAlpha2 ?? geo.country
  if (typeof name === 'string' && name.length <= 128 && name.trim()) {
    try {
      headers.set(city, encodeURIComponent(name.trim()))
    } catch {
      // Ignore malformed Unicode in the city name.
    }
  }
  if (typeof code === 'string' && /^[a-z]{2}$/i.test(code.trim())) {
    headers.set(country, code.trim().toUpperCase())
  }
}

function adapterGeo(raw: string | null): EdgeGeo | undefined {
  if (!raw) return
  try {
    return JSON.parse(raw)
  } catch {
    return
  }
}

export function clientRequestHeaders(request: EdgeRequest) {
  const headers = new Headers(request.headers)
  headers.delete(internalIp)
  for (const key of geoHeaders.edgeOne) headers.delete(key)

  // OpenNext on EdgeOne reconstructs NextRequest with clientIp and JSON geo
  // headers. Never accept these generic headers outside the adapter.
  const adapted =
    '__eoMiddlewareFetchPatched' in globalThis ||
    '__MIDDLEWARE_NEXT_REQUEST__' in globalThis
  const vercel = process.env.VERCEL === '1' || process.env.VERCEL === 'true'
  const edgeOne = adapted || !!request.eo
  // A client-supplied location from another provider must not take
  // precedence over the deployment's own weather region.
  if (edgeOne) for (const key of geoHeaders.vercel) headers.delete(key)
  if (edgeOne || vercel)
    for (const key of geoHeaders.cloudflare) headers.delete(key)
  let ip = validIp(request.eo?.clientIp)
  let geo = request.eo?.geo
  if (adapted) {
    ip ??= validIp(headers.get('clientIp'))
    geo ??= adapterGeo(headers.get('geo'))
    headers.delete('clientIp')
    headers.delete('geo')
  }
  if (geo) setGeo(headers, geo)

  // Self-hosted ingress must replace its own header and strip the others.
  // For an appending proxy only the rightmost hop is attributable to it.
  const sources = edgeOne
    ? ['eo-connecting-ip', 'x-forwarded-for']
    : vercel
      ? ['x-vercel-forwarded-for', 'x-real-ip', 'x-forwarded-for']
      : upstreamIps
  for (const key of sources) {
    if (ip) break
    const value = headers.get(key)
    ip = validIp(key === 'x-forwarded-for' ? value?.split(',').at(-1) : value)
  }
  // Better Auth must never fall through to a rejected upstream value.
  for (const key of upstreamIps) headers.delete(key)
  if (ip) headers.set(internalIp, ip)
  // EdgeOne merges overrides into the original headers, so omitting a
  // spoofed field is insufficient there. Clear it explicitly.
  if (adapted) {
    for (const key of request.headers.keys()) {
      if (!headers.has(key)) headers.set(key, '')
    }
  }
  return headers
}
