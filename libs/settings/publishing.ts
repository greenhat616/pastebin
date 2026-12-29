import type { z } from 'zod'
import type { mailSchema } from './schema'

type Writer = { emailVerified: boolean; createdAt: Date }
type Policy = Pick<
  z.infer<typeof mailSchema>,
  'verification' | 'requiredSince' | 'graceUntil'
>

// The delivery switch does not relax a previously enabled publishing rule.
// Grace is limited to accounts that predate this activation, never visitors.
export function canPublish(
  policy: Policy,
  writer: Writer | null,
  now = Date.now()
) {
  if (policy.verification !== 'required_write') return true
  if (!writer) return false
  if (writer.emailVerified) return true
  return (
    !!policy.requiredSince &&
    !!policy.graceUntil &&
    writer.createdAt.getTime() < Date.parse(policy.requiredSince) &&
    now < Date.parse(policy.graceUntil)
  )
}
