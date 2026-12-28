import { z } from 'zod'

export const StepUpPurposeSchema = z.enum([
  'general',
  'modify_password',
  'manage_passkeys',
  'unlink_account'
])

export type StepUpPurpose = z.infer<typeof StepUpPurposeSchema>
