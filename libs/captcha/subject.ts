import 'server-only'
import { randomUUID } from 'node:crypto'
import { cookies } from 'next/headers'
import { env } from '@/env.mjs'

export const guestCookie = 'pesto_captcha_guest'
export function guestSubject(cookie?: string | null) {
  return cookie && /^[a-f0-9-]{36}$/.test(cookie) ? 'guest:' + cookie : ''
}

export async function browserSubject(
  sessionId: string | undefined,
  issue = false
) {
  if (sessionId) return 'session:' + sessionId
  const jar = await cookies()
  const existing = guestSubject(jar.get(guestCookie)?.value)
  if (existing || !issue) return existing
  const id = randomUUID()
  jar.set(guestCookie, id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: new URL(env.NEXT_PUBLIC_APP_URL).protocol === 'https:',
    path: '/',
    maxAge: 3600
  })
  return guestSubject(id)
}
