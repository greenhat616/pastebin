'use client'

import {
  requestSignInWithWebAuthnAction,
  signInWithPasswordAction,
  verifySignInWithWebAuthnAction
} from '@/actions/auth'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { toaster } from '@/components/ui/toaster'
import { CredentialsAuthType } from '@/enums/app'
import {
  SignInWithPasswordSchema,
  SignInWithWebAuthnSchema
} from '@/libs/validation/auth'
import { getFieldError } from '@/libs/validation/messages'
import { Input } from '@chakra-ui/react'
import {
  browserSupportsWebAuthn,
  startAuthentication
} from '@simplewebauthn/browser'
import { useForm } from '@tanstack/react-form'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import { useSearchParams } from 'next/navigation'
import { useState, useSyncExternalStore } from 'react'

const subscribeNoop = () => () => {}

export default function Credentials() {
  const t = useTranslations()
  const searchParams = useSearchParams()
  const callbackUrl = searchParams.get('callbackUrl') || undefined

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

  const {
    executeAsync: requestWebAuthn,
    isPending: isRequestWebAuthnPending,
    result: webAuthnRequestResult
  } = useAction(requestSignInWithWebAuthnAction)

  const { executeAsync: verifyWebAuthn, isPending: isVerifyWebAuthnPending } =
    useAction(verifySignInWithWebAuthnAction)

  const form = useForm({
    defaultValues: {
      email: '',
      password: ''
    },
    validators: {
      onSubmit: ({ value }) => {
        const schema =
          effectiveAuthType === CredentialsAuthType.Password
            ? SignInWithPasswordSchema
            : SignInWithWebAuthnSchema
        const parsed = schema.safeParse(value)
        if (parsed.success) return undefined

        const fields: Partial<Record<'email' | 'password', string>> = {}
        for (const issue of parsed.error.issues) {
          const key = issue.path[0]
          if ((key === 'email' || key === 'password') && !fields[key]) {
            fields[key] = issue.message
          }
        }
        return { fields }
      }
    },
    onSubmit: async ({ value }) => {
      if (effectiveAuthType === CredentialsAuthType.Password) {
        await signInWithPassword({
          email: value.email,
          password: value.password,
          callbackUrl
        })
        return
      }

      const requestRes = await requestWebAuthn({ email: value.email })
      if (requestRes?.serverError?.code === 'NO_AUTHENTICATOR_FOUND') {
        setAuthType(CredentialsAuthType.Password)
        return
      }
      if (!requestRes?.data) {
        if (requestRes?.serverError) {
          toaster.error({
            title: t('auth.signin.credentials.feedback.error.title'),
            description: t(
              'auth.signin.credentials.feedback.error.description',
              {
                error: requestRes.serverError.message
              }
            ),
            duration: 5000
          })
        }
        return
      }

      setWebAuthnPending(true)
      try {
        let asseResp
        try {
          asseResp = await startAuthentication(requestRes.data)
        } catch (error) {
          console.error(error)
          toaster.create({
            title: t('auth.signin.credentials.feedback.error.title'),
            description: t(
              'auth.signin.credentials.feedback.error.description',
              {
                error:
                  error instanceof Error && error.name === 'NotAllowedError'
                    ? t('auth.signin.form.feedback.error.not_allowed_error')
                    : 'Unknown error'
              }
            ),
            type: 'error',
            duration: 5000
          })
          return
        }

        const verifyRes = await verifyWebAuthn({
          callbackUrl,
          ctx: asseResp
        })
        if (verifyRes?.serverError) {
          toaster.create({
            title: t('auth.signin.credentials.feedback.error.title'),
            description: t(
              'auth.signin.credentials.feedback.error.description',
              {
                error: verifyRes.serverError.message
              }
            ),
            type: 'error',
            duration: 5000
          })
        }
      } finally {
        setWebAuthnPending(false)
      }
    }
  })

  const serverEmailErrors =
    effectiveAuthType === CredentialsAuthType.Password
      ? passwordResult.validationErrors?.fieldErrors?.email
      : webAuthnRequestResult.validationErrors?.fieldErrors?.email
  const serverPasswordErrors =
    passwordResult.validationErrors?.fieldErrors?.password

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
            serverEmailErrors,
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
                name={field.name}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
            </Field>
          )
        }}
      </form.Field>

      {effectiveAuthType === CredentialsAuthType.Password && (
        <form.Field name="password">
          {(field) => {
            const errorText = getFieldError(
              field.state.meta.errors,
              serverPasswordErrors,
              t
            )
            return (
              <Field invalid={!!errorText} errorText={errorText}>
                <Input
                  variant="outline"
                  placeholder={t(
                    'auth.signin.credentials.placeholder.password'
                  )}
                  rounded="xl"
                  size="lg"
                  type="password"
                  name={field.name}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )
          }}
        </form.Field>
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
              loadingText={t('auth.signin.credentials.loading')}
              type="submit"
            >
              {t('auth.signin.credentials.button')}
            </Button>
          )
        }}
      </form.Subscribe>
    </form>
  )
}
