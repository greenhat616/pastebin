import { weatherConfig } from '@/libs/weather/config'
import { connection } from 'next/server'

const headers = { 'Cache-Control': 'private, no-store' }

export async function GET(request: Request) {
  await connection()
  const config = weatherConfig()
  if (!config) return new Response(null, { status: 404, headers })
  const signal = AbortSignal.timeout(2000)
  const empty = () => new Response(null, { status: 204, headers })
  async function respond(epoch: string) {
    const { getCurrentActiveUser } = await import('@/libs/dal/auth')
    if (!(await getCurrentActiveUser()))
      return new Response(null, { status: 401, headers })
    const id = new URL(request.url).searchParams.get('cityId')
    const { cityById } = await import('@/libs/weather/cities')
    const city =
      id !== null
        ? cityById(id)
        : (await import('@/libs/weather/region')).resolveRegion(request.headers)
    if (!city)
      return Response.json(
        { cityId: null },
        { headers, status: id === null ? 200 : 400 }
      )
    const { forecast } = await import('@/libs/weather/provider')
    const data = await forecast(city, epoch, signal)
    return data
      ? Response.json({ cityId: city.id, ...data }, { headers })
      : empty()
  }
  try {
    return await Promise.race([
      respond(config.epoch),
      new Promise<Response>((resolve) =>
        signal.addEventListener('abort', () => resolve(empty()), { once: true })
      )
    ])
  } catch {
    return empty()
  }
}
