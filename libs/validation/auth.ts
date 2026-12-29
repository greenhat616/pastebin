import { CredentialsAuthType } from '@/enums/app'
import { z } from 'zod'
import { proofSchema } from '@/libs/captcha/proof'

/**
 * Verify the auth type
 */
export const CredentialsAuthTypeSchema = z
  .enum(CredentialsAuthType, {
    error: 'auth.credentials.auth_type.invalid'
  })
  .default(CredentialsAuthType.Password)

export const RequestSignUpWithWebAuthnSchema = z.object({
  email: z
    .string()
    .min(1, {
      error: 'auth.signup.form.feedback.email.required'
    })
    .pipe(
      z.email({
        error: 'auth.signup.form.feedback.email.invalid'
      })
    ),
  nickname: z.string().trim().min(1, {
    error: 'auth.signup.form.feedback.nickname.required'
  })
})

export type RequestSignUpWithWebAuthn = z.infer<
  typeof RequestSignUpWithWebAuthnSchema
>

export const RegistrationResponseJSONSchema = z.object(
  {
    id: z.string().min(1),
    rawId: z.string().min(1),
    response: z.object({
      clientDataJSON: z.string().min(1),
      attestationObject: z.string().min(1),
      authenticatorData: z.string().optional(),
      transports: z
        .array(
          z.enum([
            'ble',
            'cable',
            'hybrid',
            'internal',
            'nfc',
            'smart-card',
            'usb'
          ])
        )
        .optional(),
      publicKeyAlgorithm: z.number().optional(),
      publicKey: z.string().optional()
    }),
    authenticatorAttachment: z.enum(['platform', 'cross-platform']).optional(),
    clientExtensionResults: z.object({
      appid: z.boolean().optional(),
      credProps: z
        .object({
          rk: z.boolean().optional()
        })
        .optional(),
      hmacCreateSecret: z.boolean().optional()
    }),
    type: z.enum(['public-key'])
  },
  {
    error: 'auth.credentials.feedback.webauthn_registration.invalid'
  }
)

export const VerifySignUpWithWebAuthnSchema = z.object({
  email: z
    .string()
    .min(1, {
      error: 'auth.signup.form.feedback.email.required'
    })
    .pipe(
      z.email({
        error: 'auth.signup.form.feedback.email.invalid'
      })
    ),
  name: z.string().min(1, {
    error: 'auth.signup.form.feedback.nickname.required'
  }),
  ctx: RegistrationResponseJSONSchema
})

export const AuthenticationResponseJSONSchema = z.object(
  {
    id: z.string().min(1),
    rawId: z.string().min(1),
    response: z.object({
      clientDataJSON: z.string().min(1),
      authenticatorData: z.string().min(1),
      signature: z.string().min(1),
      userHandle: z.string().optional()
    }),
    authenticatorAttachment: z.enum(['platform', 'cross-platform']).optional(),
    clientExtensionResults: z.object({
      appid: z.boolean().optional(),
      credProps: z
        .object({
          rk: z.boolean().optional()
        })
        .optional(),
      hmacCreateSecret: z.boolean().optional()
    }),
    type: z.enum(['public-key'])
  },
  {
    error: 'auth.credentials.feedback.webauthn_authentication.invalid'
  }
)

export const VerifySignInWithWebAuthnSchema = z.object({
  email: z
    .string()
    .min(1, {
      error: 'auth.signup.form.feedback.email.required'
    })
    .pipe(
      z.email({
        error: 'auth.signup.form.feedback.email.invalid'
      })
    ),
  ctx: AuthenticationResponseJSONSchema
})

const signUpWithPasswordBaseShape = {
  email: z
    .string()
    .min(1, {
      error: 'auth.signup.form.feedback.email.required'
    })
    .pipe(
      z.email({
        error: 'auth.signup.form.feedback.email.invalid'
      })
    ),
  nickname: z.string().trim().min(1, {
    error: 'auth.signup.form.feedback.nickname.required'
  }),
  password: z.string().min(1, {
    error: 'auth.signup.form.feedback.password.required'
  }),
  password_confirmation: z.string().min(1, {
    error: 'auth.signup.form.feedback.password_confirmation.required'
  })
}

export const SignUpWithPasswordSchema = z
  .object(signUpWithPasswordBaseShape)
  .refine((data) => data.password === data.password_confirmation, {
    error: 'auth.signup.form.feedback.password_confirmation.mismatch',
    path: ['password_confirmation']
  })

export const SignUpWithPasswordActionSchema = z
  .object({
    ...signUpWithPasswordBaseShape,
    captcha: proofSchema.optional(),
    callbackUrl: z.string().optional()
  })
  .refine((data) => data.password === data.password_confirmation, {
    error: 'auth.signup.form.feedback.password_confirmation.mismatch',
    path: ['password_confirmation']
  })

export type SignUpWithPassword = z.infer<typeof SignUpWithPasswordSchema>

export const SignInWithWebAuthnSchema = z.object({
  email: z
    .string()
    .min(1, {
      error: 'auth.signin.credentials.feedback.email.required'
    })
    .pipe(
      z.email({
        error: 'auth.signin.credentials.feedback.email.invalid'
      })
    )
})

export type SignInWithWebAuthn = z.infer<typeof SignInWithWebAuthnSchema>

export const SignInWithPasswordSchema = z.object({
  email: z
    .string()
    .min(1, {
      error: 'auth.signin.credentials.feedback.email.required'
    })
    .pipe(
      z.email({
        error: 'auth.signin.credentials.feedback.email.invalid'
      })
    ),
  password: z.string().min(1, {
    error: 'auth.signin.credentials.feedback.password.required'
  })
})

export const SignInWithPasswordActionSchema = SignInWithPasswordSchema.extend({
  captcha: proofSchema.optional(),
  callbackUrl: z.string().optional()
})

export type SignInWithPassword = z.infer<typeof SignInWithPasswordSchema>

export const ForgotPasswordSchema = z.object({
  captcha: proofSchema.optional(),
  email: z.email({
    error: 'auth.forgot_password.form.feedback.email.invalid'
  })
})

export type ForgotPassword = z.infer<typeof ForgotPasswordSchema>

export const PasswordResetSchema = z
  .object({
    captcha: proofSchema.optional(),
    token: z
      .string({
        error: 'auth.reset_password.form.feedback.token.required'
      })
      .min(1, {
        error: 'auth.reset_password.form.feedback.token.invalid'
      }),
    password: z
      .string({
        error: 'auth.reset_password.form.feedback.password.required'
      })
      .min(1, {
        error: 'auth.reset_password.form.feedback.password.required'
      })
      .max(256),
    password_confirmation: z
      .string({
        error:
          'auth.reset_password.form.feedback.password_confirmation.required'
      })
      .min(1, {
        error:
          'auth.reset_password.form.feedback.password_confirmation.required'
      })
  })
  .refine((data) => data.password === data.password_confirmation, {
    error: 'auth.reset_password.form.feedback.password_confirmation.mismatch',
    path: ['password_confirmation']
  })

export type PasswordReset = z.infer<typeof PasswordResetSchema>
