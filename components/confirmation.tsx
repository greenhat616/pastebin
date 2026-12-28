'use client'

import {
  confirmTwiceAction,
  requestTwiceConfirmationTokenAction
} from '@/actions/user'
import { CredentialsAuthType } from '@/enums/app'
import type { StepUpPurpose } from '@/libs/auth/step-up-types'
import { Input } from '@chakra-ui/react'
import { startAuthentication } from '@simplewebauthn/browser'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import { useCallback, useReducer, useRef } from 'react'
import { HiShieldCheck } from 'react-icons/hi2'
import { Button } from './ui/button'
import { Field } from './ui/field'
import { toaster } from './ui/toaster'

type State = {
  phase:
    | 'idle'
    | 'requesting'
    | 'awaiting_webauthn'
    | 'password_fallback'
    | 'submitting'
  password: string
}

type Action =
  | { type: 'start_request' }
  | { type: 'await_webauthn' }
  | { type: 'fallback_password' }
  | { type: 'start_submit' }
  | { type: 'set_password'; password: string }
  | { type: 'reset_to_idle' }
  | { type: 'reset_to_password' }

const initialState: State = {
  phase: 'idle',
  password: ''
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'start_request':
      return { ...state, phase: 'requesting' }
    case 'await_webauthn':
      return { ...state, phase: 'awaiting_webauthn' }
    case 'fallback_password':
      return { ...state, phase: 'password_fallback' }
    case 'start_submit':
      return { ...state, phase: 'submitting' }
    case 'set_password':
      return { ...state, password: action.password }
    case 'reset_to_idle':
      return { ...state, phase: 'idle' }
    case 'reset_to_password':
      return { ...state, phase: 'password_fallback' }
  }
}

export function TwiceConfirmation({
  onSuccess,
  purpose = 'general'
}: {
  onSuccess: () => void
  purpose?: StepUpPurpose
}) {
  const t = useTranslations()
  const [state, dispatch] = useReducer(reducer, initialState)
  const tokenRef = useRef('')
  const seqRef = useRef(0)

  const { executeAsync: requestToken } = useAction(
    requestTwiceConfirmationTokenAction
  )
  const { executeAsync: confirmTwice } = useAction(confirmTwiceAction)

  const requestTwiceConfirmation = useCallback(async () => {
    const seq = ++seqRef.current
    const token = crypto.randomUUID()
    tokenRef.current = token
    dispatch({ type: 'start_request' })

    const requestRes = await requestToken({ token, purpose })
    if (seq !== seqRef.current) return

    if (!requestRes?.data) {
      toaster.create({
        title: t('actions.user.request_twice_confirmation.failed'),
        description: requestRes?.serverError?.message ?? 'Unknown Error',
        type: 'error',
        duration: 5000
      })
      dispatch({ type: 'reset_to_idle' })
      return
    }

    if (requestRes.data.mode === 'password') {
      dispatch({ type: 'fallback_password' })
      return
    }

    dispatch({ type: 'await_webauthn' })
    let authResp
    try {
      authResp = await startAuthentication(requestRes.data.options)
    } catch (error) {
      if (seq !== seqRef.current) return
      console.error(error)
      toaster.create({
        title: t('actions.user.request_twice_confirmation.failed'),
        description:
          error instanceof Error && error.name === 'NotAllowedError'
            ? t('actions.user.request_twice_confirmation.not_allowed_error')
            : 'Unknown Error',
        type: 'error',
        duration: 5000
      })
      dispatch({ type: 'reset_to_idle' })
      return
    }

    dispatch({ type: 'start_submit' })
    const finishRes = await confirmTwice({
      authType: CredentialsAuthType.WebAuthn,
      token: tokenRef.current,
      purpose,
      ctx: authResp
    })
    if (seq !== seqRef.current) return

    if (!finishRes?.data?.confirmed) {
      toaster.create({
        title: t('actions.user.request_twice_confirmation.failed'),
        description: finishRes?.serverError?.message ?? 'Unknown Error',
        type: 'error',
        duration: 5000
      })
      dispatch({ type: 'reset_to_idle' })
      return
    }

    onSuccess()
  }, [confirmTwice, onSuccess, purpose, requestToken, t])

  const onPasswordConfirm = useCallback(async () => {
    const seq = ++seqRef.current
    dispatch({ type: 'start_submit' })

    const finishRes = await confirmTwice({
      authType: CredentialsAuthType.Password,
      token: tokenRef.current,
      purpose,
      password: state.password
    })
    if (seq !== seqRef.current) return

    if (!finishRes?.data?.confirmed) {
      toaster.create({
        title: t('actions.user.request_twice_confirmation.failed'),
        description:
          finishRes?.serverError?.message ??
          finishRes?.validationErrors?.formErrors?.[0] ??
          t('actions.user.confirm_twice.invalid_password'),
        type: 'error',
        duration: 5000
      })
      dispatch({ type: 'reset_to_password' })
      return
    }

    onSuccess()
  }, [confirmTwice, onSuccess, purpose, state.password, t])

  const isPasswordFlow =
    state.phase === 'password_fallback' ||
    (state.phase === 'submitting' && state.password.length > 0)
  const isBusy =
    state.phase === 'requesting' ||
    state.phase === 'awaiting_webauthn' ||
    state.phase === 'submitting'

  if (!isPasswordFlow) {
    return (
      <div className="flex flex-col gap-8 py-5 items-center w-full justify-center">
        <HiShieldCheck className="w-20 h-20" />
        <h1 className="text-lg font-medium">Confirm Your identity</h1>
        <Button
          width="100%"
          loading={isBusy}
          disabled={isBusy}
          loadingText="Pending"
          onClick={() => void requestTwiceConfirmation()}
        >
          Start
        </Button>
      </div>
    )
  }

  return (
    <div>
      <div className="flex flex-col gap-8 pt-5 items-center w-full justify-center">
        <Field>
          <Input
            type="password"
            placeholder="Password"
            value={state.password}
            onChange={(e) =>
              dispatch({ type: 'set_password', password: e.target.value })
            }
          />
        </Field>
        <Button
          onClick={() => void onPasswordConfirm()}
          width="100%"
          loading={state.phase === 'submitting'}
          disabled={state.phase === 'submitting'}
          loadingText="Confirming"
        >
          Confirm
        </Button>
      </div>
    </div>
  )
}
