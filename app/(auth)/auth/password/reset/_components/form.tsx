'use client'
import { useAuthCaptcha } from '@/components/captcha/useAuthCaptcha'

import { requestPasswordResetAction } from '@/actions/auth'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { toaster } from '@/components/ui/toaster'
import { ForgotPasswordSchema } from '@/libs/validation/auth'
import { getFieldError } from '@/libs/validation/messages'
import { Input, Text } from '@chakra-ui/react'
import { useForm } from '@tanstack/react-form'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import { useState } from 'react'

export function ApplyPasswordResetForm() {
  const t = useTranslations()
  const captcha = useAuthCaptcha('reset_request')
  const [submitted, setSubmitted] = useState(false)

  const { executeAsync, isPending, result } = useAction(
    requestPasswordResetAction,
    {
      onSuccess() {
        setSubmitted(true)
        toaster.success({
          title: 'Reset email sent',
          description:
            'If an account exists for that email, a password reset link has been sent.',
          duration: 5000
        })
      },
      onError({ error }) {
        toaster.error({
          title: 'Failed to request password reset',
          description: error.serverError?.message ?? 'Unknown error',
          duration: 5000
        })
      }
    }
  )

  const form = useForm({
    defaultValues: {
      email: ''
    },
    validators: {
      onSubmit: ForgotPasswordSchema
    },
    onSubmit: async ({ value }) => {
      if (!captcha.ready) return
      try {
        await executeAsync({ ...value, captcha: captcha.proof })
      } finally {
        captcha.refresh()
      }
    }
  })

  const serverFieldErrors = result.validationErrors?.fieldErrors

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <form.Field name="email">
        {(field) => {
          const errorText = getFieldError(
            field.state.meta.errors,
            serverFieldErrors?.email,
            t
          )
          return (
            <Field invalid={!!errorText} errorText={errorText}>
              <Input
                variant="outline"
                type="email"
                placeholder="Email"
                name={field.name}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                rounded="xl"
                size="lg"
              />
            </Field>
          )
        }}
      </form.Field>

      {submitted && (
        <Text fontSize="sm" color="green.600">
          If an account exists for that email, a reset link has been dispatched.
        </Text>
      )}

      {captcha.widget}
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => {
          const loading = isSubmitting || isPending
          return (
            <Button
              type="submit"
              colorPalette="teal"
              size="lg"
              rounded="xl"
              loading={loading}
              disabled={!captcha.ready || loading}
              loadingText="Sending..."
            >
              Apply Password Reset
            </Button>
          )
        }}
      </form.Subscribe>
    </form>
  )
}
