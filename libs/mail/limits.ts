import 'server-only'
import { createHmac } from 'node:crypto'
import { env } from '@/env.mjs'
import type { Prisma } from '@/generated/prisma/client'
import { appTable } from '@/libs/prisma/client'

function quotaDigest(scope: string, subject: string) {
  const secret = env.BETTER_AUTH_SECRET ?? env.NEXTAUTH_SECRET
  if (!secret) return null
  return createHmac('sha256', secret)
    .update('pesto:mail-rate:v1\0' + scope + '\0' + subject)
    .digest('hex')
}

// Atomic fixed-window admission shared by all instances. No raw email or IP
// address is retained. The scope is part of the MAC as well as the key.
export async function takeQuota(
  tx: Prisma.TransactionClient,
  scope: string,
  subject: string,
  limit: number,
  seconds = 3600
) {
  const digest = quotaDigest(scope, subject)
  if (!digest) return false
  const windowMs = seconds * 1000
  const start = new Date(Math.floor(Date.now() / windowMs) * windowMs)
  const expiry = new Date(+start + windowMs)
  const changed = await tx.$executeRaw`
    INSERT INTO ${appTable('action_rate_buckets')} AS bucket
      (scope, subject_digest, window_start, expires_at)
    VALUES (${scope}, ${digest}, ${start}, ${expiry})
    ON CONFLICT (scope,subject_digest,window_start)
    DO UPDATE SET count=bucket.count+1 WHERE bucket.count < ${limit}`
  return changed === 1
}

// One stable row per subject, so crossing a minute boundary never resets the cooldown.
export async function takeVerificationCooldown(
  tx: Prisma.TransactionClient,
  userId: string
) {
  const scope = 'verify.cooldown'
  const digest = quotaDigest(scope, userId)
  if (!digest) return false
  const changed = await tx.$executeRaw`
    INSERT INTO ${appTable('action_rate_buckets')} AS bucket
      (scope, subject_digest, window_start, expires_at)
    VALUES (${scope}, ${digest}, TIMESTAMP '1970-01-01', (clock_timestamp() AT TIME ZONE 'UTC') + INTERVAL '60 seconds')
    ON CONFLICT (scope,subject_digest,window_start)
    DO UPDATE SET expires_at=EXCLUDED.expires_at
    WHERE bucket.expires_at <= (clock_timestamp() AT TIME ZONE 'UTC')`
  return changed === 1
}
