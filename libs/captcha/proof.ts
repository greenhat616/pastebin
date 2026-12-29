import { z } from 'zod'
import type { Proof } from './types'

export const proofSchema = z.strictObject({
  challengeId: z.uuid(),
  token: z
    .string()
    .min(1)
    .max(2048)
    .regex(/^[\x21-\x7e]+$/)
})
export const authAction = z.enum([
  'signup_password',
  'login_password',
  'signup_passkey',
  'reset_request',
  'reset_complete',
  'verify_resend'
])
export type AuthAction = z.infer<typeof authAction>
export const proofIdHeader = 'x-pesto-challenge'
export const proofTokenHeader = 'x-pesto-proof'
export function proofHeaders(proof?: Proof): Record<string, string> {
  return proof
    ? { [proofIdHeader]: proof.challengeId, [proofTokenHeader]: proof.token }
    : {}
}
export function readProof(headers?: Headers) {
  const result = proofSchema.safeParse({
    challengeId: headers?.get(proofIdHeader),
    token: headers?.get(proofTokenHeader)
  })
  return result.success ? result.data : undefined
}
