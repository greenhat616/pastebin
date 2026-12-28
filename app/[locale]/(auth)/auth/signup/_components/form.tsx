'use client'

import {
  requestSignUpWithWebAuthnAction,
  signUpWithPasswordAction,
  verifySignUpWithWebAuthnAction
} from '@/actions/auth'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { toaster } from '@/components/ui/toaster'
import { CredentialsAuthType } from '@/enums/app'
import {
  RequestSignUpWithWebAuthnSchema,
  SignUpWithPasswordSchema
} from '@/libs/validation/auth'
import { getFieldError } from '@/libs/validation/messages'
import { Input } from '@chakra-ui/react'
import {
  browserSupportsWebAuthn,
  startRegistration
} from '@simplewebauthn/browser'
import type { RegistrationResponseJSON } from '@simplewebauthn/types'
import { useForm } from '@tanstack/react-form'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import { useSearchParams } from 'next/navigation'
import { useState, useSyncExternalStore } from 'react'

const subscribeNoop = () => () => {}

export default function SignUpForm() {
  const t = useTranslations()
  const callbackUrl = useSearchParams().get('callbackUrl') || undefined

  const [authType, setAuthType] = useState(CredentialsAuthType.WebAuthn)
  const [webAuthnPending, setWebAuthnPending] = useState(false)
  const webAuthnSupported = useSyncExternalStore(
    subscribeNoop,
    () => browserSupportsWebAuthn(),
    () => true
  )
  const effectiveAuthType = webAuthnSupported
    ? authType
    : CredentialsAuthType.Password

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

  const {
    executeAsync: requestWebAuthn,
    isPending: isRequestWebAuthnPending,
    result: webAuthnRequestResult
  } = useAction(requestSignUpWithWebAuthnAction, {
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

  const { executeAsync: verifyWebAuthn, isPending: isVerifyWebAuthnPending } =
    useAction(verifySignUpWithWebAuthnAction)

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
      if (effectiveAuthType === CredentialsAuthType.Password) {
        await signUpWithPassword({
          email: value.email,
          nickname: value.nickname,
          password: value.password,
          password_confirmation: value.password_confirmation,
          callbackUrl
        })
        return
      }

      const requestRes = await requestWebAuthn({
        email: value.email,
        nickname: value.nickname
      })
      if (!requestRes?.data) return

      setWebAuthnPending(true)
      try {
        let attResp: RegistrationResponseJSON
        try {
          attResp = await startRegistration(requestRes.data)
        } catch (error) {
          console.error(error)
          toaster.error({
            title: t('auth.signup.form.feedback.error.title'),
            description: t('auth.signup.form.feedback.error.description', {
              error:
                error instanceof Error
                  ? error.name === 'InvalidStateError'
                    ? t('auth.signup.form.feedback.error.invalid_state_error')
                    : error.name === 'NotAllowedError'
                      ? t('auth.signup.form.feedback.error.not_allowed_error')
                      : 'Unknown error'
                  : 'Unknown error'
            }),
            duration: 5000
          })
          return
        }

        const verifyRes = await verifyWebAuthn({
          callbackUrl,
          ctx: attResp
        })
        if (verifyRes?.serverError) {
          toaster.error({
            title: t('auth.signup.form.feedback.error.title'),
            description: t('auth.signup.form.feedback.error.description', {
              error: verifyRes.serverError.message
            }),
            duration: 5000
          })
        }
      } finally {
        setWebAuthnPending(false)
      }
    }
  })

  const serverErrors =
    effectiveAuthType === CredentialsAuthType.Password
      ? passwordResult.validationErrors?.fieldErrors
      : webAuthnRequestResult.validationErrors?.fieldErrors

  const isBusy =
    isPasswordPending ||
    isRequestWebAuthnPending ||
    isVerifyWebAuthnPending ||
    webAuthnPending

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
                passwordResult.validationErrors?.fieldErrors?.password,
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
                passwordResult.validationErrors?.fieldErrors
                  ?.password_confirmation,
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

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => {
          const loading = isSubmitting || isBusy
          return (
            <Button
              colorScheme="gray"
              size="lg"
              rounded="xl"
              loading={loading}
              disabled={loading}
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
        colorScheme="gray"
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
