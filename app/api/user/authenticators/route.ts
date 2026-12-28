import { ResponseCode } from '@/enums/response'
import { auth } from '@/libs/auth'
import { verifyStepUpCookie } from '@/libs/auth/step-up'
import { getCurrentSessionId } from '@/libs/dal/auth'
import client from '@/libs/prisma/client'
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

  try {
    const sessionId = await getCurrentSessionId(req.auth.user.id)
    await verifyStepUpCookie({
      expectedUserId: req.auth.user.id,
      expectedSessionId: sessionId,
      expectedPurpose: 'manage_passkeys'
    })
  } catch (e) {
    return fail(ResponseCode.NotAuthorized, {
      message: (e as Error).message,
      status: 401
    })
  }

  const authenticators = await client.authenticator.findMany({
    where: { userId: req.auth.user.id },
    orderBy: { createdAt: 'desc' },
    select: {
      name: true,
      credentialID: true,
      updatedAt: true,
      createdAt: true
    }
  })

  return success(
    authenticators.map(
      (authenticator) =>
        ({
          name: authenticator.name ?? undefined,
          credentialID: authenticator.credentialID,
          updatedAt: authenticator.updatedAt,
          createdAt: authenticator.createdAt
        }) satisfies APIAuthenticatorResponse
    )
  )
}) as unknown as (req: NextRequest) => Promise<NextResponse>
