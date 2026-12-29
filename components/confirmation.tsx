'use client'

import { useAuthCaptcha } from '@/components/captcha/useAuthCaptcha'
import { proofHeaders } from '@/libs/captcha/proof'
import { authClient } from '@/libs/auth/client'
import { Flex, Input, Stack, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useCallback, useReducer, useEffect } from 'react'
import { HiShieldCheck } from 'react-icons/hi2'
import { Button } from './ui/button'
import { Field } from './ui/field'
import { toaster } from './ui/toaster'

type State = {
  phase: 'idle' | 'authenticating' | 'password_fallback' | 'submitting_password'
  password: string
}

type Action =
  | { type: 'start_passkey' }
  | { type: 'switch_password' }
  | { type: 'start_password' }
  | { type: 'set_password'; password: string }
  | { type: 'reset_idle' }
  | { type: 'reset_password' }

const initialState: State = {
  phase: 'idle',
  password: ''
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'start_passkey':
      return { ...state, phase: 'authenticating' }
    case 'switch_password':
      return { ...state, phase: 'password_fallback' }
    case 'start_password':
      return { ...state, phase: 'submitting_password' }
    case 'set_password':
      return { ...state, password: action.password }
    case 'reset_idle':
      return { ...state, phase: 'idle' }
    case 'reset_password':
      return { ...state, phase: 'password_fallback' }
  }
}

/**
 * In-place step-up re-authentication backed by Better Auth's native `freshAge`.
 * Re-authenticating with a Passkey or Password issues a fresh session so
 * `stepUpActionClient` and Better Auth sensitive endpoints succeed immediately.
 */
export function TwiceConfirmation({
  onSuccess,
  onChallengeActive,
  userEmail
}: {
  onSuccess: () => void
  onChallengeActive?: (active: boolean) => void
  userEmail: string
}) {
  const t = useTranslations()
  const [state, dispatch] = useReducer(reducer, initialState)

  const isPasswordMode =
    state.phase === 'password_fallback' || state.phase === 'submitting_password'
  const captcha = useAuthCaptcha(isPasswordMode ? 'login_password' : null)
  useEffect(() => {
    if (!captcha.required) return
    onChallengeActive?.(true)
    return () => onChallengeActive?.(false)
  }, [captcha.required, onChallengeActive])
  const onPasskeyConfirm = useCallback(async () => {
    dispatch({ type: 'start_passkey' })
    const res = await authClient.signIn.passkey()
    if (res?.error) {
      toaster.create({
        title: t('actions.user.request_twice_confirmation.failed'),
        description:
          res.error.message ??
          t('components.twice_confirmation.passkey_failed'),
        type: 'error',
        duration: 5000
      })
      dispatch({ type: 'reset_idle' })
      return
    }
    onSuccess()
  }, [onSuccess, t])

  const onPasswordConfirm = async () => {
    if (
      !state.password ||
      !captcha.ready ||
      state.phase !== 'password_fallback'
    )
      return
    dispatch({ type: 'start_password' })
    try {
      const res = await authClient.signIn.email(
        {
          email: userEmail,
          password: state.password
        },
        { headers: proofHeaders(captcha.proof) }
      )
      if (res?.error) {
        toaster.create({
          title: t('actions.user.request_twice_confirmation.failed'),
          description:
            res.error.code === 'CAPTCHA_REQUIRED'
              ? t('errors.captcha_required')
              : t('actions.user.confirm_twice.invalid_password'),
          type: 'error',
          duration: 5000
        })
        captcha.refresh()
        dispatch({ type: 'reset_password' })
        return
      }
      onSuccess()
    } catch {
      captcha.refresh()
      dispatch({ type: 'reset_password' })
      toaster.error({ title: t('errors.operation_failed') })
    }
  }

  const shieldBadge = (
    <Flex
      align="center"
      justify="center"
      boxSize="14"
      rounded="full"
      bg="teal.subtle"
      color="teal.fg"
      borderWidth="1px"
      borderColor="teal.muted"
    >
      <HiShieldCheck className="h-7 w-7" aria-hidden="true" />
    </Flex>
  )

  if (!isPasswordMode) {
    return (
      <Stack gap="4" py="3" align="center" w="full">
        {shieldBadge}
        <Stack gap="1" align="center" textAlign="center">
          <Text fontSize="lg" fontWeight="semibold" color="fg">
            {t('components.twice_confirmation.title')}
          </Text>
          <Text fontSize="sm" color="fg.muted">
            {t('components.twice_confirmation.description')}
          </Text>
        </Stack>
        <Stack gap="2.5" w="full" pt="1">
          <Button
            width="100%"
            colorPalette="teal"
            variant="solid"
            rounded="lg"
            loading={state.phase === 'authenticating'}
            disabled={state.phase === 'authenticating'}
            loadingText={t('components.twice_confirmation.verifying')}
            onClick={() => void onPasskeyConfirm()}
          >
            {t('components.twice_confirmation.verify_with_passkey')}
          </Button>
          <Button
            width="100%"
            variant="outline"
            colorPalette="gray"
            rounded="lg"
            borderColor="border"
            disabled={state.phase === 'authenticating'}
            onClick={() => dispatch({ type: 'switch_password' })}
          >
            {t('components.twice_confirmation.use_password_instead')}
          </Button>
        </Stack>
      </Stack>
    )
  }

  return (
    <form
      className="w-full"
      onSubmit={(e) => {
        e.preventDefault()
        void onPasswordConfirm()
      }}
    >
      <Stack gap="4" py="3" align="center" w="full">
        {shieldBadge}
        <Stack gap="1" align="center" textAlign="center">
          <Text fontSize="lg" fontWeight="semibold" color="fg">
            {t('components.twice_confirmation.title')}
          </Text>
          <Text fontSize="sm" color="fg.muted">
            {t('components.twice_confirmation.description')}
          </Text>
        </Stack>
        <Field w="full">
          <Input
            type="password"
            h="10"
            bg="bg.canvas"
            borderColor="border"
            rounded="lg"
            placeholder={t('components.twice_confirmation.current_password')}
            value={state.password}
            onChange={(e) =>
              dispatch({ type: 'set_password', password: e.target.value })
            }
          />
        </Field>
        {captcha.widget}
        <Stack gap="2.5" w="full">
          <Button
            type="submit"
            width="100%"
            colorPalette="teal"
            variant="solid"
            rounded="lg"
            loading={state.phase === 'submitting_password'}
            disabled={!captcha.ready || state.phase === 'submitting_password'}
            loadingText={t('components.twice_confirmation.confirming')}
          >
            {t('components.twice_confirmation.confirm')}
          </Button>
          <Button
            type="button"
            width="100%"
            variant="ghost"
            colorPalette="gray"
            rounded="lg"
            disabled={state.phase === 'submitting_password'}
            onClick={() => dispatch({ type: 'reset_idle' })}
          >
            {t('components.twice_confirmation.use_passkey_instead')}
          </Button>
        </Stack>
      </Stack>
    </form>
  )
}
