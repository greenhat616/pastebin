import 'server-only'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { ActionError } from '@/libs/action-error'
import { getSiteSettings } from '@/libs/dal/settings'
import client, { appTable } from '@/libs/prisma/client'
import type { Prisma } from '@/generated/prisma/client'
import {
  forcedActions,
  digest,
  turnstileConfig,
  type TurnstileConfig
} from './config'
import { requiresCaptcha, type Actor } from './policy'
import { turnstile } from './turnstile'
import type {
  Challenge,
  ChallengeAction,
  Proof,
  PublicChallenge,
  Verdict
} from './types'

export const proofSchema = z.strictObject({
  challengeId: z.uuid(),
  token: z.string().min(1).max(2048).regex(/^\S+$/)
})
// Construct only from server state. Use an authenticated session ID or a
// random HttpOnly cookie, never a request-supplied user ID or target label.
type Binding = { action: ChallengeAction; subject: string; target: string }
type Operation = Binding & {
  action: Exclude<ChallengeAction, 'admin_test'>
  actor?: Actor
}
function binding(config: TurnstileConfig, input: Binding) {
  return digest(
    config.bindingKey,
    'binding',
    input.action,
    input.subject,
    input.target
  )
}
async function reserve(
  tx: Prisma.TransactionClient,
  config: TurnstileConfig,
  subject: string,
  admin: boolean
) {
  const scope = admin ? 'captcha.admin' : 'captcha.issue'
  const hashed = digest(config.rateKey, scope, subject)
  const limit = admin ? 1 : 10
  const changed = await tx.$executeRaw`
    INSERT INTO ${appTable('action_rate_buckets')} AS b
      (scope,subject_digest,window_start,expires_at)
    VALUES (${scope},${hashed},TIMESTAMP '1970-01-01',(clock_timestamp() AT TIME ZONE 'UTC') + INTERVAL '60 seconds')
    ON CONFLICT (scope,subject_digest,window_start) DO UPDATE SET
      count=CASE WHEN b.expires_at<=statement_timestamp() AT TIME ZONE 'UTC' THEN 1 ELSE b.count+1 END,
      expires_at=CASE WHEN b.expires_at<=statement_timestamp() AT TIME ZONE 'UTC' THEN EXCLUDED.expires_at ELSE b.expires_at END
    WHERE b.count<${limit} OR b.expires_at<=statement_timestamp() AT TIME ZONE 'UTC'`
  if (!changed) throw new ActionError('CONFLICT', 'admin.ops.limited')
}
async function issue(
  tx: Prisma.TransactionClient,
  input: Binding,
  version: number,
  rateSubject: string
): Promise<Challenge> {
  const config = turnstileConfig()
  if (!config || !input.subject || !rateSubject)
    throw new ActionError('VALIDATION_FAILED', 'admin.ops.captchaUnavailable')
  await reserve(tx, config, rateSubject, input.action === 'admin_test')
  const id = randomUUID()
  const expiresAt = Date.now() + 300000
  await tx.captchaChallenge.create({
    data: {
      id,
      action: input.action,
      provider: 'turnstile',
      generation: config.generation,
      policyVersion: version,
      bindingDigest: binding(config, input),
      expiresAt: new Date(expiresAt)
    },
    select: { id: true }
  })
  return {
    required: true,
    provider: 'turnstile',
    siteKey: config.siteKey,
    action: input.action,
    id,
    expiresAt
  }
}

export async function issueChallenge(
  input: Operation
): Promise<PublicChallenge> {
  const { captcha } = await getSiteSettings()
  if (
    !requiresCaptcha(captcha.value, input.action, forcedActions(), input.actor)
  )
    return { required: false }
  return client.$transaction((tx) =>
    issue(tx, input, captcha.version, input.subject)
  )
}
export function issueAdminTest(
  tx: Prisma.TransactionClient,
  sessionId: string,
  actorId: string,
  requestId: string,
  version: number
) {
  return issue(
    tx,
    { subject: sessionId, target: requestId, action: 'admin_test' },
    version,
    actorId
  )
}

// The claim commits before network I/O. Failed attempts stay spent until cleanup.
// The partial unique index also serializes the same token on different IDs.
async function consume(
  input: Binding,
  version: number,
  proof: Proof
): Promise<Verdict> {
  try {
    const config = turnstileConfig()
    if (!config || !input.subject || !proofSchema.safeParse(proof).success)
      return 'REJECTED'
    const tokenDigest = digest(
      config.bindingKey,
      'token',
      'turnstile',
      proof.token
    )
    const bindingDigest = binding(config, input)
    const claimed = await client.$executeRaw`
      UPDATE ${appTable('captcha_challenges')} SET state='verifying',token_digest=${tokenDigest}
      WHERE id=${proof.challengeId}::uuid AND provider='turnstile' AND action=${input.action}
        AND binding_digest=${bindingDigest} AND generation=${config.generation} AND policy_version=${version}
        AND state='issued' AND expires_at>(clock_timestamp() AT TIME ZONE 'UTC')`
    if (claimed !== 1) return 'REJECTED'
    const result = await turnstile(config).verify({
      action: input.action,
      proof
    })
    if (result !== 'PASSED') return result
    // Fence in-flight changes in the consume statement, without a settings read round trip.
    const consumed = await client.$executeRaw`
      UPDATE ${appTable('captcha_challenges')}
      SET state='consumed',consumed_at=clock_timestamp() AT TIME ZONE 'UTC'
      WHERE id=${proof.challengeId}::uuid AND state='verifying' AND token_digest=${tokenDigest}
        AND generation=${config.generation} AND expires_at>(clock_timestamp() AT TIME ZONE 'UTC')
        AND policy_version=(SELECT version FROM ${appTable('site_settings')} WHERE key='captcha')`
    return consumed === 1 ? 'PASSED' : 'REJECTED'
  } catch {
    // Unique violations, storage faults and malformed replies never grant access.
    return 'UNAVAILABLE'
  }
}
export async function verifyChallenge(input: Operation, proof?: Proof) {
  const { captcha } = await getSiteSettings()
  if (
    !requiresCaptcha(captcha.value, input.action, forcedActions(), input.actor)
  )
    return 'SKIPPED'
  if (!proof) return 'REJECTED'
  return consume(input, captcha.version, proof)
}

export function verifyAdminTest(
  sessionId: string,
  requestId: string,
  version: number,
  proof: Proof
) {
  return consume(
    { subject: sessionId, target: requestId, action: 'admin_test' },
    version,
    proof
  )
}
