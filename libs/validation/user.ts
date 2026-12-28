import { z } from 'zod'

export const UserProfileFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, {
      error: 'validation.user.name_too_short'
    })
    .max(64, {
      error: 'validation.user.name_too_long'
    }),
  website: z
    .string()
    .trim()
    .refine((val) => val === '' || z.url().safeParse(val).success, {
      error: 'validation.user.website_invalid'
    }),
  bio: z.string().trim().max(500, {
    error: 'validation.user.bio_too_long'
  })
})

export const UserProfileSchema = UserProfileFormSchema.extend({
  website: UserProfileFormSchema.shape.website.optional(),
  bio: UserProfileFormSchema.shape.bio.optional()
})

export type UserProfile = z.infer<typeof UserProfileSchema>

export const ChangePasswordSchema = z
  .object({
    password: z
      .string({
        error: 'components.change_password_form.feedback.password.required'
      })
      .min(1, {
        error: 'components.change_password_form.feedback.password.required'
      })
      .max(256),
    password_confirmation: z
      .string({
        error:
          'components.change_password_form.feedback.password_confirmation.required'
      })
      .min(1, {
        error:
          'components.change_password_form.feedback.password_confirmation.required'
      })
  })
  .refine((data) => data.password === data.password_confirmation, {
    error:
      'components.change_password_form.feedback.password_confirmation.mismatch',
    path: ['password_confirmation']
  })

export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>

export const SupportedOAuthProviderSchema = z.enum(['github', 'google'], {
  error: 'actions.user.link_account.unsupported_provider'
})

export type SupportedOAuthProvider = z.infer<
  typeof SupportedOAuthProviderSchema
>
