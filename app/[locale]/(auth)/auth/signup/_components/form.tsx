'use client'

import { signUpAction, verifySignUpWithWebAuthnAction } from '@/actions/auth'
import { CredentialsAuthType } from '@/enums/app'
import { ResponseCode } from '@/enums/response'
import { useSubmitForm } from '@/hooks/actions'
import { SignUpWithPassword } from '@/libs/validation/auth'
import { translateIfKey } from '@/utils/strings'
import { Input } from '@chakra-ui/react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { toaster } from '@/components/ui/toaster'
import {
  browserSupportsWebAuthn,
  startRegistration
} from '@simplewebauthn/browser'
import {
  PublicKeyCredentialCreationOptionsJSON,
  RegistrationResponseJSON
} from '@simplewebauthn/types'
import { useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { useState, useSyncExternalStore, useTransition } from 'react'

import { useFormStatus } from 'react-dom'

// type State = {
//   form: {
//     email: string
//     nickname: string
//     password: string
//     password_confirmation: string
//   }
//   error: {
//     email?: string
//     nickname?: string
//     password?: string
//     password_confirmation?: string
//   }
// }

function Submit({ pending }: { pending: boolean }) {
  const t = useTranslations()
  const { pending: formPending } = useFormStatus()
  // if (!pending && state.error) {
  // }
  return (
    <Button
      colorScheme="gray"
      size="lg"
      rounded="xl"
      loading={pending || formPending}
      loadingText={t('auth.signup.form.loading')}
      type="submit"
    >
      {t('auth.signup.form.buttons.submit')}
    </Button>
  )
}

// const initialState = {
//   // form: {
//   //   email: '',
//   //   nickname: '',
//   //   password: '',
//   //   password_confirmation: ''
//   // },
//   error: '',
//   issues: [],
//   ts: 0
// } as ActionReturn<SignUp, object>

const subscribeNoop = () => () => {}

export default function SignUpForm() {
  const t = useTranslations()
  const [isVerifyWebauthnPending, startTransition] = useTransition()
  const callbackURL = useSearchParams().get('callbackUrl')

  // Form
  const [authType, setAuthType] = useState(CredentialsAuthType.WebAuthn) // Prefer WebAuthn
  const webAuthnSupported = useSyncExternalStore(
    subscribeNoop,
    () => browserSupportsWebAuthn(),
    () => true
  )
  const effectiveAuthType = webAuthnSupported
    ? authType
    : CredentialsAuthType.Password
  const signUp = signUpAction.bind(null, callbackURL || undefined)
  const { state, action } = useSubmitForm<
    SignUpWithPassword,
    PublicKeyCredentialCreationOptionsJSON
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  >(signUp as any, {
    onSuccess: async (state) => {
      // console.log(state)

      startTransition(async () => {
        // In current case, if enter this branch, it means this request is a webauthn request
        let attResp: RegistrationResponseJSON
        try {
          // Pass the options to the authenticator and wait for a response
          attResp = await startRegistration(state.data!)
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

        try {
          const result = await verifySignUpWithWebAuthnAction(
            callbackURL || undefined,
            {
              ctx: attResp
            }
          )
          if (!result) return // It means redirect
          // Due to not redirect, there should be error
          if (result.status !== ResponseCode.OK) throw new Error(result.error)
        } catch (error) {
          console.error(error)
          toaster.error({
            title: t('auth.signup.form.feedback.error.title'),
            description: t('auth.signup.form.feedback.error.description', {
              error: translateIfKey(t, 'Unknown error')
            }),
            duration: 5000
          })
        }
      })
    },
    onError: (state) => {
      toaster.error({
        title: t('auth.signup.form.feedback.error.title'),
        description: t('auth.signup.form.feedback.error.description', {
          error: translateIfKey(t, state?.error || 'Unknown error')
        }),
        duration: 5000
      })
    }
  })
  const msgs = state?.issues?.reduce(
    (acc, issue) => {
      for (const path of issue.path) {
        // console.log(translateIfKey(t, issue.message))
        if (!acc[path as keyof typeof acc])
          acc[path as keyof typeof acc] = translateIfKey(t, issue.message)
      }
      return acc
    },
    {
      email: undefined as string | undefined,
      nickname: undefined as string | undefined,
      password: undefined as string | undefined,
      password_confirmation: undefined as string | undefined
    }
  )

  return (
    <form className="grid cols-1 gap-4" action={action}>
      <Field invalid={!!msgs?.email} errorText={msgs?.email}>
        <Input
          variant="outline"
          placeholder={t('auth.signup.form.placeholder.email')}
          name="email"
          rounded="xl"
          size="lg"
        />
      </Field>

      <Field invalid={!!msgs?.nickname} errorText={msgs?.nickname}>
        <Input
          variant="outline"
          placeholder={t('auth.signup.form.placeholder.nickname')}
          name="nickname"
          rounded="xl"
          size="lg"
        />
      </Field>
      {effectiveAuthType === CredentialsAuthType.Password && (
        <>
          <Field invalid={!!msgs?.password} errorText={msgs?.password}>
            <Input
              variant="outline"
              placeholder={t('auth.signup.form.placeholder.password')}
              rounded="xl"
              type="password"
              name="password"
              size="lg"
            />
          </Field>
          <Field
            invalid={!!msgs?.password_confirmation}
            errorText={msgs?.password_confirmation}
          >
            <Input
              variant="outline"
              placeholder={t(
                'auth.signup.form.placeholder.password_confirmation'
              )}
              type="password"
              name="password_confirmation"
              rounded="xl"
              size="lg"
            />
          </Field>
        </>
      )}
      <input
        className="hidden"
        type="hidden"
        name="auth_type"
        value={effectiveAuthType}
      />
      <Submit pending={isVerifyWebauthnPending} />
      <Button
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
