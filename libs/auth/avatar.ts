import { env } from '@/env.mjs'
import crypto from 'node:crypto'
import 'server-only'

/**
 * Generates an avatar URL on the server using Node's built-in `node:crypto` MD5,
 * eliminating client-side `md5` hashing and keeping email hashing server-only.
 */
export function buildUserAvatarUrl(
  email: string | null | undefined,
  avatar?: string | null
): string {
  if (avatar) return avatar
  const normalized = (email ?? '').trim().toLowerCase()
  const hash = normalized
    ? crypto.createHash('md5').update(normalized).digest('hex')
    : ''
  return env.NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR.replace('{hash}', hash)
}
