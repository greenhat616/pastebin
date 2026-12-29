import 'server-only'
import { createHmac } from 'node:crypto'
import { env } from '@/env.mjs'
import type { Prisma } from '@/generated/prisma/client'
import { appTable } from '@/libs/prisma/client'

// Atomic fixed-window admission shared by all instances. No raw email or IP
// address is retained. The scope is part of the MAC as well as the key.
export async function takeQuota(
  tx: Prisma.TransactionClient,
  scope: string,
  subject: string,
  limit: number,
  seconds = 3600
) {
  const secret = env.BETTER_AUTH_SECRET ?? env.NEXTAUTH_SECRET
  if (!secret) return false
  const digest = createHmac('sha256', secret)
    .update('pesto:mail-rate:v1\0' + scope + '\0' + subject)
    .digest('hex')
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
