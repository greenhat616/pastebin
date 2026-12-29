import { ResponseCode } from '@/enums/response'
import { env } from '@/env.mjs'
import { cleanupExpired } from '@/libs/services/tasks/cleanup-expired'
import { recordSnapshot } from '@/libs/services/tasks/snapshot'
import { retryRefreshes } from '@/libs/services/tasks/refresh'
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
    const run = await cleanupExpired()
    if (run.status === 'failed')
      return fail(ResponseCode.InternalError, { status: 500 })
    // Independent maintenance must not rerun a committed cleanup on failure.
    await retryRefreshes().catch(() => console.error('Cache sweep unavailable'))
    await recordSnapshot().catch(() =>
      console.error('Overview snapshot unavailable')
    )
    return success(null)
  } catch {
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
