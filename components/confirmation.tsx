'use client'

import { authClient } from '@/libs/auth/client'
import { Input } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useCallback, useReducer } from 'react'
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
  userEmail
}: {
  onSuccess: () => void
  userEmail: string
}) {
  const t = useTranslations()
  const [state, dispatch] = useReducer(reducer, initialState)

  const onPasskeyConfirm = useCallback(async () => {
    dispatch({ type: 'start_passkey' })
    const res = await authClient.signIn.passkey()
    if (res?.error) {
      toaster.create({
        title: t('actions.user.request_twice_confirmation.failed'),
        description: res.error.message ?? 'Passkey verification failed',
        type: 'error',
        duration: 5000
      })
      dispatch({ type: 'reset_idle' })
      return
    }
    onSuccess()
  }, [onSuccess, t])

  const onPasswordConfirm = useCallback(async () => {
    if (!state.password) return
    dispatch({ type: 'start_password' })
    const res = await authClient.signIn.email({
      email: userEmail,
      password: state.password
    })
    if (res?.error) {
      toaster.create({
        title: t('actions.user.request_twice_confirmation.failed'),
        description:
          res.error.message ?? t('actions.user.confirm_twice.invalid_password'),
        type: 'error',
        duration: 5000
      })
      dispatch({ type: 'reset_password' })
      return
    }
    onSuccess()
  }, [onSuccess, state.password, t, userEmail])

  const isPasswordMode =
    state.phase === 'password_fallback' || state.phase === 'submitting_password'

  if (!isPasswordMode) {
    return (
      <div className="flex flex-col gap-4 py-5 items-center w-full justify-center">
        <HiShieldCheck className="w-20 h-20" />
        <h1 className="text-lg font-medium">Confirm Your identity</h1>
        <Button
          width="100%"
          loading={state.phase === 'authenticating'}
          disabled={state.phase === 'authenticating'}
          loadingText="Verifying"
          onClick={() => void onPasskeyConfirm()}
        >
          Verify with Passkey
        </Button>
        <Button
          width="100%"
          variant="outline"
          disabled={state.phase === 'authenticating'}
          onClick={() => dispatch({ type: 'switch_password' })}
        >
          Use Password Instead
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 pt-5 items-center w-full justify-center">
      <Field>
        <Input
          type="password"
          placeholder="Current password"
          value={state.password}
          onChange={(e) =>
            dispatch({ type: 'set_password', password: e.target.value })
          }
        />
      </Field>
      <Button
        onClick={() => void onPasswordConfirm()}
        width="100%"
        loading={state.phase === 'submitting_password'}
        disabled={state.phase === 'submitting_password'}
        loadingText="Confirming"
      >
        Confirm
      </Button>
      <Button
        width="100%"
        variant="ghost"
        disabled={state.phase === 'submitting_password'}
        onClick={() => dispatch({ type: 'reset_idle' })}
      >
        Use Passkey Instead
      </Button>
    </div>
  )
}
