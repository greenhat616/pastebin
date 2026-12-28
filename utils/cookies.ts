import { env } from '@/env.mjs'
import { verifyStepUpCookie } from '@/libs/auth/step-up'
import type { StepUpPurpose } from '@/libs/auth/step-up-types'
import { getCurrentSessionId } from '@/libs/dal/auth'
import { sign, unsign } from 'cookie-signature'
import type { ResponseCookie } from 'next/dist/compiled/@edge-runtime/cookies'
import { cookies } from 'next/headers'
import 'server-only'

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

export async function checkTwiceSignedCookie(
  expectedUserId: string,
  expectedPurpose?: StepUpPurpose
) {
  const sessionId = await getCurrentSessionId(expectedUserId)
  await verifyStepUpCookie({
    expectedUserId,
    expectedSessionId: sessionId,
    expectedPurpose
  })
}
