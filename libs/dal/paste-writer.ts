import 'server-only'
import { cookies, headers } from 'next/headers'
import { ActionError } from '@/libs/action-error'
import { requireActiveSession } from '@/libs/dal/admin/auth'
import { getCurrentSession } from '@/libs/dal/auth'

// Capture the original names before Better Auth's nextCookies plugin expires
// revoked cookies. Never retry the failed authenticated write as a guest.
export async function optionalPasteWriter() {
  const names = ((await headers()).get('cookie') ?? '')
    .split(';')
    .map((pair) => pair.trim().split('=', 1)[0])
    .filter((name) =>
      /^(?:__Secure-)?better-auth[.-]session_(?:token|data)(?:\.\d+)?$/.test(
        name
      )
    )
  if (await getCurrentSession()) return requireActiveSession()
  if (!names.length) return null
  const store = await cookies()
  for (const name of names) {
    store.set(name, '', {
      path: '/',
      maxAge: 0,
      httpOnly: true,
      secure: name.startsWith('__Secure-')
    })
  }
  throw new ActionError('UNAUTHORIZED', 'errors.unauthorized')
}
