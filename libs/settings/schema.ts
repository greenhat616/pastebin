import { z } from 'zod'

export const mailSchema = z.strictObject({
  enabled: z.boolean(),
  passwordReset: z.boolean(),
  verification: z.enum(['off', 'optional', 'required_write']),
  requiredSince: z.iso.datetime().nullable(),
  graceUntil: z.iso.datetime().nullable(),
  limits: z.strictObject({
    resetPerAddressHour: z.int().positive(),
    verifyPerDay: z.int().positive()
  })
})

export const contentAction = z.enum([
  'snippet_member',
  'gist_create',
  'gist_revision',
  'comment_create',
  'comment_reply',
  'comment_edit'
])
export const captchaAction = z.enum([
  ...contentAction.options,
  'snippet_guest',
  'login_password',
  'signup_password',
  'signup_passkey',
  'reset_request',
  'reset_complete',
  'verify_resend'
])

export const captchaSchema = z.strictObject({
  actions: z.record(captchaAction, z.boolean()),
  exemptVerified: z.array(contentAction).max(contentAction.options.length),
  exemptAdmin: z.array(contentAction).max(contentAction.options.length)
})

export type CaptchaPolicy = z.infer<typeof captchaSchema>
export type CaptchaAction = z.infer<typeof captchaAction>
export const displaySchema = z.strictObject({
  blogUrl: z
    .string()
    .max(512)
    .regex(/^https:\/\/[^/\s\\@?#\p{Cc}]+(?:[/?#][^\s\\\p{Cc}]*)?$/iu)
    .pipe(z.url({ protocol: /^https$/ }))
    .nullable(),
  hitokotoEnabled: z.boolean()
})
export type DisplaySettings = z.infer<typeof displaySchema>

function row<T extends z.ZodType>(key: string, value: T) {
  return z.strictObject({
    key: z.literal(key),
    value,
    schemaVersion: z.literal(1),
    version: z.int().positive(),
    updatedAt: z.date()
  })
}

export const settingRows = {
  mail: row('mail', mailSchema),
  captcha: row('captcha', captchaSchema),
  display: row('display', displaySchema)
}

export const settingsSchema = z.strictObject(settingRows)
export type SettingKey = keyof typeof settingRows
