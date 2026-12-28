import { ResponseCode } from '@/enums/response'
import { Role } from '@/enums/user'
import { env } from '@/env.mjs'
import { invalidatePasteCache } from '@/libs/dal/paste'
import client from '@/libs/prisma/client'
import { fail, success } from '@/utils/response'
import crypto from 'node:crypto'
import { NextRequest } from 'next/server'

function isAuthorizedCronRequest(req: NextRequest): boolean {
  const expectedToken = env.CRON_TASK_TOKEN
  const authHeader = req.headers.get('Authorization')
  if (!expectedToken || !authHeader) return false

  const expectedHeader = `Bearer ${expectedToken}`
  const providedBuf = Buffer.from(authHeader)
  const expectedBuf = Buffer.from(expectedHeader)
  if (providedBuf.length !== expectedBuf.length) return false

  return crypto.timingSafeEqual(providedBuf, expectedBuf)
}

export async function GET(req: NextRequest) {
  if (!isAuthorizedCronRequest(req)) {
    return fail(ResponseCode.NotAuthorized, { status: 401 })
  }

  try {
    // 1. Check if the first user is admin, if not, grant admin role to it.
    const firstUser = await client.user.findFirst({
      where: {
        deletedAt: null
      },
      orderBy: {
        createdAt: 'asc'
      },
      select: {
        id: true,
        role: true
      }
    })
    if (firstUser && firstUser.role !== Role.Admin) {
      await client.user.update({
        where: {
          id: firstUser.id
        },
        data: {
          role: Role.Admin
        }
      })
    }

    // 2. Physically delete expired pastes (and their comments first due to RESTRICT FK)
    const expiredPastes = await client.paste.findMany({
      where: {
        expiredAt: {
          lte: new Date()
        }
      },
      select: {
        id: true
      }
    })
    if (expiredPastes.length > 0) {
      const expiredIds = expiredPastes.map((paste) => paste.id)
      await client.$transaction([
        client.comment.deleteMany({
          where: {
            pasteId: {
              in: expiredIds
            }
          }
        }),
        client.paste.deleteMany({
          where: {
            id: {
              in: expiredIds
            }
          }
        })
      ])
      for (const id of expiredIds) {
        invalidatePasteCache(id)
      }
    }

    return success(null)
  } catch (error) {
    console.error(error)
    return fail(ResponseCode.InternalError, { status: 500 })
  }
}
