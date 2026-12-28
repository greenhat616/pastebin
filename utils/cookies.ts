import { env } from '@/env.mjs'
import { sign, unsign } from 'cookie-signature'
import type { ResponseCookie } from 'next/dist/compiled/@edge-runtime/cookies'
import { cookies } from 'next/headers'
import 'server-only'
import { z } from 'zod'

export class CookieSignatureMismatchError extends Error {
  constructor() {
    super('Cookie signature mismatch')
  }
}

export async function setCookie(
  name: string,
  value: string,
  options: Partial<ResponseCookie & { sign: boolean }> = {}
) {
  const cookies_jar = await cookies()
  cookies_jar.set(
    name,
    options.sign ? sign(value, env.NEXTAUTH_SECRET) : value,
    options
  )
}

export async function getCookie(
  name: string,
  options: Partial<{ signed: boolean }> = {}
) {
  const cookies_jar = await cookies()
  const item = cookies_jar.get(name)
  if (options.signed) {
    if (!item) return null
    const unsigned = unsign(item.value, env.NEXTAUTH_SECRET)
    if (!unsigned) throw new CookieSignatureMismatchError()
    return {
      ...item,
      value: unsigned
    }
  }
  return item
}

export async function deleteCookie(name: string) {
  const cookies_jar = await cookies()
  cookies_jar.delete(name)
}

export async function checkTwiceSignedCookie(expectedUserId?: string) {
  const signedTwiceConfirmationToken = await getCookie('user.twice_confirmed', {
    signed: true
  })
  if (!signedTwiceConfirmationToken) throw new Error('No signed token found')
  const arr = signedTwiceConfirmationToken.value.split('.')
  if (arr.length !== 2 && arr.length !== 3) {
    throw new Error('Invalid signed token')
  }
  z.string().uuid().parse(arr[0]) // Check token
  const issuedAt = Number(arr[1])
  if (!Number.isFinite(issuedAt) || Date.now() - issuedAt > 1000 * 60 * 15) {
    // 15 minutes
    throw new Error('Token expired')
  }
  if (expectedUserId) {
    if (arr.length !== 3 || arr[2] !== expectedUserId) {
      throw new Error('Invalid signed token owner')
    }
  }
}
