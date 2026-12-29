import { ResponseCode } from '@/enums/response'
import { env } from '@/env.mjs'
import { invalidatePasteCommentsCache } from '@/libs/comments/cache'
import { invalidatePasteCache } from '@/libs/dal/paste'
import client from '@/libs/prisma/client'
import { fail, success } from '@/utils/response'
import crypto from 'node:crypto'
import { NextRequest } from 'next/server'

function timingSafeStringEqual(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided)
  const expectedBuf = Buffer.from(expected)
  if (providedBuf.length !== expectedBuf.length) return false

  return crypto.timingSafeEqual(providedBuf, expectedBuf)
}

function hasValidBearerToken(req: NextRequest, expectedToken: string): boolean {
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return false

  return timingSafeStringEqual(authHeader, `Bearer ${expectedToken}`)
}

async function isAuthorizedPostRequest(
  req: NextRequest,
  expectedToken: string
): Promise<boolean> {
  if (hasValidBearerToken(req, expectedToken)) {
    return true
  }

  try {
    const body: unknown = await req.json()
    if (
      typeof body !== 'object' ||
      body === null ||
      !('cron_secret' in body) ||
      typeof (body as { cron_secret: unknown }).cron_secret !== 'string'
    ) {
      return false
    }

    return timingSafeStringEqual(
      (body as { cron_secret: string }).cron_secret,
      expectedToken
    )
  } catch {
    return false
  }
}

async function executeScheduledTask() {
  try {
    // Include soft-deleted pastes and clean up comments first.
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
        invalidatePasteCommentsCache(id)
      }
    }

    return success(null)
  } catch (error) {
    console.error(error)
    return fail(ResponseCode.InternalError, { status: 500 })
  }
}

export async function GET(req: NextRequest) {
  const expectedToken = env.CRON_TASK_TOKEN
  if (!expectedToken || !hasValidBearerToken(req, expectedToken)) {
    return fail(ResponseCode.NotAuthorized, { status: 401 })
  }

  return executeScheduledTask()
}

export async function POST(req: NextRequest) {
  const expectedToken = env.CRON_TASK_TOKEN
  if (!expectedToken || !(await isAuthorizedPostRequest(req, expectedToken))) {
    return fail(ResponseCode.NotAuthorized, { status: 401 })
  }

  return executeScheduledTask()
}
