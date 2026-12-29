'use client'
import { useAuthCaptcha } from '@/components/captcha/useAuthCaptcha'

import { signInWithPasswordAction } from '@/actions/auth'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { toaster } from '@/components/ui/toaster'
import { authClient } from '@/libs/auth/client'
import { SignInWithPasswordSchema } from '@/libs/validation/auth'
import { getFieldError } from '@/libs/validation/messages'
import { sanitizeCallbackUrl } from '@/utils/url'
import { Input } from '@chakra-ui/react'
import { useForm } from '@tanstack/react-form'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'

export default function Credentials() {
  const t = useTranslations()
  const captcha = useAuthCaptcha('login_password')
  const router = useRouter()
  const searchParams = useSearchParams()
  const callbackUrl = searchParams.get('callbackUrl') || undefined

  const [passkeyPending, setPasskeyPending] = useState(false)

  // Enable Passkey Conditional UI (autofill) on browsers supporting conditional mediation
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof PublicKeyCredential === 'undefined' ||
      typeof PublicKeyCredential.isConditionalMediationAvailable !== 'function'
    ) {
      return
    }

    let cancelled = false
    void PublicKeyCredential.isConditionalMediationAvailable().then(
      (available) => {
        if (!available || cancelled) return
        void authClient.signIn
          .passkey({ autoFill: true })
          .then((res) => {
            if (cancelled || !res?.data) return
            const target = sanitizeCallbackUrl(
              callbackUrl,
              window.location.origin
            )
            router.push(target)
            router.refresh()
          })
          .catch(() => {
            // Ignore aborted conditional mediation when user navigates away
          })
      }
    )

    return () => {
      cancelled = true
    }
  }, [callbackUrl, router])

  const {
    executeAsync: signInWithPassword,
    isPending: isPasswordPending,
    result: passwordResult
  } = useAction(signInWithPasswordAction, {
    onError({ error }) {
      if (error.serverError) {
        toaster.error({
          title: t('auth.signin.credentials.feedback.error.title'),
          description: t('auth.signin.credentials.feedback.error.description', {
            error: error.serverError.message
          }),
          duration: 5000
        })
      }
    }
  })

  const onSignInWithPasskey = useCallback(async () => {
    setPasskeyPending(true)
    try {
      const res = await authClient.signIn.passkey()
      if (res?.error) {
        toaster.error({
          title: t('auth.signin.credentials.feedback.error.title'),
          description: t('auth.signin.credentials.feedback.error.description', {
            error:
              res.error.message ??
              t('auth.signin.webauthn.feedback.auth_invalid')
          }),
          duration: 5000
        })
        return
      }
      const target = sanitizeCallbackUrl(callbackUrl, window.location.origin)
      router.push(target)
      router.refresh()
    } finally {
      setPasskeyPending(false)
    }
  }, [callbackUrl, router, t])

  const form = useForm({
    defaultValues: {
      email: '',
      password: ''
    },
    validators: {
      onSubmit: SignInWithPasswordSchema
    },
    onSubmit: async ({ value }) => {
      if (!captcha.ready) return
      try {
        await signInWithPassword({
          captcha: captcha.proof,
          email: value.email,
          password: value.password,
          callbackUrl
        })
      } finally {
        captcha.refresh()
      }
    }
  })

  const serverFieldErrors = passwordResult.validationErrors?.fieldErrors

  return (
    <form
      className="grid cols-1 gap-4"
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
                placeholder={t('auth.signin.credentials.placeholder.email')}
                rounded="xl"
                size="lg"
                type="email"
                autoComplete="username webauthn"
                name={field.name}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )
        }}
      </form.Field>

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
                placeholder={t('auth.signin.credentials.placeholder.password')}
                rounded="xl"
                size="lg"
                type="password"
                autoComplete="current-password webauthn"
                name={field.name}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )
        }}
      </form.Field>

      {captcha.widget}
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => {
          const loading = isSubmitting || isPasswordPending
          return (
            <Button
              colorPalette="teal"
              size="lg"
              rounded="xl"
              loading={loading}
              disabled={!captcha.ready || loading || passkeyPending}
              loadingText={t('auth.signin.credentials.loading')}
              type="submit"
            >
              {t('auth.signin.credentials.button')}
            </Button>
          )
        }}
      </form.Subscribe>

      <Button
        type="button"
        variant="outline"
        size="lg"
        rounded="xl"
        loading={passkeyPending}
        disabled={passkeyPending || isPasswordPending}
        onClick={() => void onSignInWithPasskey()}
      >
        {t('auth.signin.credentials.button')} (Passkey)
      </Button>
    </form>
  )
}
