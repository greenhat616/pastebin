import { wrapTranslationKey } from '@/utils/strings'
import { z } from 'zod'

export const UserProfileSchema = z.object({
  bio: z.string().optional(),
  website: z.url().optional(),
  name: z.string().min(1, {
    error: wrapTranslationKey('validation.user.name_too_short')
  })
})

export type UserProfile = z.infer<typeof UserProfileSchema>

export const ChangePasswordSchema = z
  .object({
    password: z.string({
      error: wrapTranslationKey(
        'components.change_password_form.feedback.password.required'
      )
    }),
    password_confirmation: z.string({
      error: wrapTranslationKey(
        'components.change_password_form.feedback.password_confirmation.required'
      )
    })
  })
  .refine((data) => data.password === data.password_confirmation, {
    error: wrapTranslationKey(
      'components.change_password_form.feedback.password_confirmation.mismatch'
    ),
    path: ['password_confirmation']
  })
