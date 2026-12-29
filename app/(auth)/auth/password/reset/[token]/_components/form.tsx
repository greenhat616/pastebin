'use client'
import { useAuthCaptcha } from '@/components/captcha/useAuthCaptcha'

import { resetPasswordAction } from '@/actions/auth'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { toaster } from '@/components/ui/toaster'
import { useRouter } from '@/libs/navigation'
import { PasswordResetSchema } from '@/libs/validation/auth'
import { getFieldError } from '@/libs/validation/messages'
import { Input } from '@chakra-ui/react'
import { useForm } from '@tanstack/react-form'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'

export function PasswordResetForm({ token }: { token: string }) {
  const t = useTranslations()
  const captcha = useAuthCaptcha('reset_complete')
  const router = useRouter()

  const { executeAsync, isPending, result } = useAction(resetPasswordAction, {
    onSuccess() {
      toaster.success({
        title: 'Password reset successful',
        description: 'You can now sign in with your new password.',
        duration: 5000
      })
      router.push('/auth/signin')
    },
    onError({ error }) {
      toaster.error({
        title: 'Failed to reset password',
        description: error.serverError?.message ?? 'Invalid or expired token',
        duration: 5000
      })
    }
  })

  const form = useForm({
    defaultValues: {
      token,
      password: '',
      password_confirmation: ''
    },
    validators: {
      onSubmit: PasswordResetSchema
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
      <form.Field name="password">
        {(field) => {
          const errorText = getFieldError(
            field.state.meta.errors,
            serverFieldErrors?.password,
            t
          )
          return (
            <Field invalid={!!errorText} errorText={errorText}>
              <Input
                variant="outline"
                type="password"
                placeholder="New Password"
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

      <form.Field name="password_confirmation">
        {(field) => {
          const errorText = getFieldError(
            field.state.meta.errors,
            serverFieldErrors?.password_confirmation,
            t
          )
          return (
            <Field invalid={!!errorText} errorText={errorText}>
              <Input
                variant="outline"
                type="password"
                placeholder="Confirm Password"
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
              loadingText="Resetting..."
            >
              Reset Password
            </Button>
          )
        }}
      </form.Subscribe>
    </form>
  )
}
