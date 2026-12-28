import { env } from '@/env.mjs'
import {
  StepUpPurposeSchema,
  type StepUpPurpose
} from '@/libs/auth/step-up-types'
import { EncryptJWT, jwtDecrypt } from 'jose'
import { cookies } from 'next/headers'
import crypto from 'node:crypto'
import 'server-only'

export const STEP_UP_CHALLENGE_COOKIE = 'user.twice_confirmed_challenge'
export const STEP_UP_CONFIRMED_COOKIE = 'user.twice_confirmed'
const STEP_UP_TTL_SECONDS = 60 * 15 // 15 minutes
const STEP_UP_ISSUER = 'pastebin:step-up'
const STEP_UP_AUDIENCE = 'pastebin:step-up'

function deriveKey(domain: 'challenge' | 'confirmed'): Uint8Array {
  return crypto
    .createHash('sha256')
    .update(`${env.NEXTAUTH_SECRET}:step-up:${domain}`)
    .digest()
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge
  }
}

export type StepUpChallengeClaims = {
  sub: string
  sid: string
  purpose: StepUpPurpose
  nonce: string
}

export type StepUpConfirmedClaims = {
  sub: string
  sid: string
  purpose: StepUpPurpose
  jti: string
}

export async function issueStepUpChallengeCookie(params: {
  userId: string
  sessionId: string
  purpose: StepUpPurpose
  nonce: string
}): Promise<string> {
  const token = await new EncryptJWT({
    sid: params.sessionId,
    purpose: params.purpose,
    nonce: params.nonce
  })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setSubject(params.userId)
    .setIssuer(STEP_UP_ISSUER)
    .setAudience(STEP_UP_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${STEP_UP_TTL_SECONDS}s`)
    .encrypt(deriveKey('challenge'))

  const cookieStore = await cookies()
  cookieStore.set(
    STEP_UP_CHALLENGE_COOKIE,
    token,
    cookieOptions(STEP_UP_TTL_SECONDS)
  )
  return token
}

export async function consumeStepUpChallengeCookie(params: {
  expectedUserId: string
  expectedSessionId: string
  expectedPurpose: StepUpPurpose
  expectedNonce: string
}): Promise<StepUpChallengeClaims> {
  const cookieStore = await cookies()
  const raw = cookieStore.get(STEP_UP_CHALLENGE_COOKIE)?.value
  cookieStore.delete(STEP_UP_CHALLENGE_COOKIE)

  if (!raw) {
    throw new Error('Missing step-up challenge cookie')
  }

  const { payload } = await jwtDecrypt(raw, deriveKey('challenge'), {
    issuer: STEP_UP_ISSUER,
    audience: STEP_UP_AUDIENCE
  })

  const parsedPurpose = StepUpPurposeSchema.safeParse(payload.purpose)
  if (
    !parsedPurpose.success ||
    typeof payload.sub !== 'string' ||
    typeof payload.sid !== 'string' ||
    typeof payload.nonce !== 'string'
  ) {
    throw new Error('Invalid step-up challenge payload')
  }

  if (
    payload.sub !== params.expectedUserId ||
    payload.sid !== params.expectedSessionId ||
    payload.nonce !== params.expectedNonce ||
    (parsedPurpose.data !== params.expectedPurpose &&
      parsedPurpose.data !== 'general')
  ) {
    throw new Error('Step-up challenge binding mismatch')
  }

  return {
    sub: payload.sub,
    sid: payload.sid,
    purpose: parsedPurpose.data,
    nonce: payload.nonce
  }
}

export async function issueStepUpCookie(params: {
  userId: string
  sessionId: string
  purpose: StepUpPurpose
  jti: string
}): Promise<string> {
  const token = await new EncryptJWT({
    sid: params.sessionId,
    purpose: params.purpose
  })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setSubject(params.userId)
    .setJti(params.jti)
    .setIssuer(STEP_UP_ISSUER)
    .setAudience(STEP_UP_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${STEP_UP_TTL_SECONDS}s`)
    .encrypt(deriveKey('confirmed'))

  const cookieStore = await cookies()
  cookieStore.set(
    STEP_UP_CONFIRMED_COOKIE,
    token,
    cookieOptions(STEP_UP_TTL_SECONDS)
  )
  return token
}

export async function verifyStepUpCookie(params: {
  expectedUserId: string
  expectedSessionId: string
  expectedPurpose?: StepUpPurpose
}): Promise<StepUpConfirmedClaims> {
  const cookieStore = await cookies()
  const raw = cookieStore.get(STEP_UP_CONFIRMED_COOKIE)?.value
  if (!raw) {
    throw new Error('No step-up confirmation token found')
  }

  const { payload } = await jwtDecrypt(raw, deriveKey('confirmed'), {
    issuer: STEP_UP_ISSUER,
    audience: STEP_UP_AUDIENCE
  })

  const parsedPurpose = StepUpPurposeSchema.safeParse(payload.purpose)
  if (
    !parsedPurpose.success ||
    typeof payload.sub !== 'string' ||
    typeof payload.sid !== 'string' ||
    typeof payload.jti !== 'string'
  ) {
    throw new Error('Invalid step-up confirmation payload')
  }

  if (payload.sub !== params.expectedUserId) {
    throw new Error('Step-up token user mismatch')
  }

  if (payload.sid !== params.expectedSessionId) {
    throw new Error('Step-up token session mismatch')
  }

  if (
    params.expectedPurpose &&
    parsedPurpose.data !== params.expectedPurpose &&
    parsedPurpose.data !== 'general'
  ) {
    throw new Error('Step-up token purpose mismatch')
  }

  return {
    sub: payload.sub,
    sid: payload.sid,
    purpose: parsedPurpose.data,
    jti: payload.jti
  }
}

export async function clearStepUpCookie(): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.delete(STEP_UP_CONFIRMED_COOKIE)
  cookieStore.delete(STEP_UP_CHALLENGE_COOKIE)
}
