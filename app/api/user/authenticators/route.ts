import { ResponseCode } from '@/enums/response'
import { auth } from '@/libs/auth'
import client from '@/libs/prisma/client'
import { checkTwiceSignedCookie } from '@/utils/cookies'
import { fail, success } from '@/utils/response'
import { NextRequest, type NextResponse } from 'next/server'

export type APIAuthenticatorResponse = {
  name?: string
  credentialID: string
  updatedAt: Date
  createdAt: Date
}

export const GET = auth(async function (req): Promise<NextResponse> {
  if (!req.auth) return fail(ResponseCode.NotAuthorized, { status: 401 })
  // Check signed token
  try {
    await checkTwiceSignedCookie(req.auth.user.id)
  } catch (e) {
    return fail(ResponseCode.NotAuthorized, {
      message: (e as Error).message,
      status: 401
    })
  }

  // Get authenticators
  const authenticators = await client.authenticator.findMany({
    where: { userId: req.auth.user.id },
    orderBy: { createdAt: 'desc' }
  })
  return success(
    authenticators.map(
      (authenticator) =>
        ({
          name: authenticator.name,
          credentialID: authenticator.credentialID,
          updatedAt: authenticator.updatedAt, // Last used
          createdAt: authenticator.createdAt
        }) as APIAuthenticatorResponse
    )
  )
}) as unknown as (req: NextRequest) => Promise<NextResponse>
