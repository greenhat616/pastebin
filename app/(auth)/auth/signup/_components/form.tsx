'use client'
import { useAuthCaptcha } from '@/components/captcha/useAuthCaptcha'
import { preparePasskeySignupAction } from '@/actions/auth-captcha'

import { signUpWithPasswordAction } from '@/actions/auth'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { toaster } from '@/components/ui/toaster'
import { CredentialsAuthType } from '@/enums/app'
import { authClient } from '@/libs/auth/client'
import {
  RequestSignUpWithWebAuthnSchema,
  SignUpWithPasswordSchema
} from '@/libs/validation/auth'
import { getFieldError } from '@/libs/validation/messages'
import { sanitizeCallbackUrl } from '@/utils/url'
import { Input } from '@chakra-ui/react'
import { useForm } from '@tanstack/react-form'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState, useSyncExternalStore } from 'react'

const subscribeNoop = () => () => {}

function supportsWebAuthn(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined'
  )
}

export default function SignUpForm() {
  const t = useTranslations()
  const router = useRouter()
  const callbackUrl = useSearchParams().get('callbackUrl') || undefined

  const [authType, setAuthType] = useState(CredentialsAuthType.WebAuthn)
  const [passkeyPending, setPasskeyPending] = useState(false)
  const webAuthnSupported = useSyncExternalStore(
    subscribeNoop,
    supportsWebAuthn,
    () => true
  )
  const effectiveAuthType = webAuthnSupported
    ? authType
    : CredentialsAuthType.Password

  const captcha = useAuthCaptcha(
    effectiveAuthType === CredentialsAuthType.Password
      ? 'signup_password'
      : 'signup_passkey'
  )
  const {
    executeAsync: signUpWithPassword,
    isPending: isPasswordPending,
    result: passwordResult
  } = useAction(signUpWithPasswordAction, {
    onError({ error }) {
      if (error.serverError) {
        toaster.error({
          title: t('auth.signup.form.feedback.error.title'),
          description: t('auth.signup.form.feedback.error.description', {
            error: error.serverError.message
          }),
          duration: 5000
        })
      }
    }
  })

  const form = useForm({
    defaultValues: {
      email: '',
      nickname: '',
      password: '',
      password_confirmation: ''
    },
    validators: {
      onSubmit: ({ value }) => {
        const schema =
          effectiveAuthType === CredentialsAuthType.Password
            ? SignUpWithPasswordSchema
            : RequestSignUpWithWebAuthnSchema
        const parsed = schema.safeParse(value)
        if (parsed.success) return undefined

        const fields: Partial<
          Record<
            'email' | 'nickname' | 'password' | 'password_confirmation',
            string
          >
        > = {}
        for (const issue of parsed.error.issues) {
          const key = issue.path[0]
          if (
            (key === 'email' ||
              key === 'nickname' ||
              key === 'password' ||
              key === 'password_confirmation') &&
            !fields[key]
          ) {
            fields[key] = issue.message
          }
        }
        return { fields }
      }
    },
    onSubmit: async ({ value }) => {
      if (!captcha.ready) return
      if (effectiveAuthType === CredentialsAuthType.Password) {
        try {
          await signUpWithPassword({
            captcha: captcha.proof,
            email: value.email,
            nickname: value.nickname,
            password: value.password,
            password_confirmation: value.password_confirmation,
            callbackUrl
          })
        } finally {
          captcha.refresh()
        }
        return
      }

      setPasskeyPending(true)
      try {
        if (captcha.proof) {
          const ticket = await preparePasskeySignupAction({
            email: value.email,
            name: value.nickname,
            captcha: captcha.proof
          })
          if (!ticket.data?.ready) {
            toaster.error({ title: t('errors.captcha_required') })
            return
          }
        }
        const res = await authClient.passkey.addPasskey({
          name: value.nickname,
          context: JSON.stringify({
            email: value.email,
            name: value.nickname
          }),
          createSession: true
        })
        if (res?.error) {
          toaster.error({
            title: t('auth.signup.form.feedback.error.title'),
            description: t('auth.signup.form.feedback.error.description', {
              error: res.error.message ?? 'Unknown error'
            }),
            duration: 5000
          })
          return
        }
        const target = sanitizeCallbackUrl(callbackUrl, window.location.origin)
        router.push(target)
        router.refresh()
      } catch {
        toaster.error({ title: t('errors.operation_failed') })
      } finally {
        captcha.refresh()
        setPasskeyPending(false)
      }
    }
  })

  const serverErrors = passwordResult.validationErrors?.fieldErrors
  const isBusy = isPasswordPending || passkeyPending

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
            serverErrors?.email,
            t
          )
          return (
            <Field invalid={!!errorText} errorText={errorText}>
              <Input
                variant="outline"
                placeholder={t('auth.signup.form.placeholder.email')}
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

      <form.Field name="nickname">
        {(field) => {
          const errorText = getFieldError(
            field.state.meta.errors,
            serverErrors?.nickname,
            t
          )
          return (
            <Field invalid={!!errorText} errorText={errorText}>
              <Input
                variant="outline"
                placeholder={t('auth.signup.form.placeholder.nickname')}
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

      {effectiveAuthType === CredentialsAuthType.Password && (
        <>
          <form.Field name="password">
            {(field) => {
              const errorText = getFieldError(
                field.state.meta.errors,
                serverErrors?.password,
                t
              )
              return (
                <Field invalid={!!errorText} errorText={errorText}>
                  <Input
                    variant="outline"
                    placeholder={t('auth.signup.form.placeholder.password')}
                    rounded="xl"
                    type="password"
                    name={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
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
                serverErrors?.password_confirmation,
                t
              )
              return (
                <Field invalid={!!errorText} errorText={errorText}>
                  <Input
                    variant="outline"
                    placeholder={t(
                      'auth.signup.form.placeholder.password_confirmation'
                    )}
                    type="password"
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
        </>
      )}

      {captcha.widget}
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => {
          const loading = isSubmitting || isBusy
          return (
            <Button
              colorPalette="teal"
              size="lg"
              rounded="xl"
              loading={loading}
              disabled={loading || !captcha.ready}
              loadingText={t('auth.signup.form.loading')}
              type="submit"
            >
              {t('auth.signup.form.buttons.submit')}
            </Button>
          )
        }}
      </form.Subscribe>

      <Button
        type="button"
        variant="outline"
        colorPalette="gray"
        size="lg"
        rounded="xl"
        onClick={() => {
          setAuthType(
            effectiveAuthType === CredentialsAuthType.WebAuthn
              ? CredentialsAuthType.Password
              : CredentialsAuthType.WebAuthn
          )
        }}
      >
        {t('auth.signup.form.buttons.toggle', {
          auth_type: t(
            `auth.type.${
              effectiveAuthType === CredentialsAuthType.WebAuthn
                ? 'credentials'
                : 'webauthn'
            }`
          )
        })}
      </Button>
    </form>
  )
}
