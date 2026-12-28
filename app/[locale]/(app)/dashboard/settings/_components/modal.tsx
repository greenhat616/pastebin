'use client'

import {
  requestAddWebAuthnAction,
  verifyAddWebAuthnAction
} from '@/actions/auth'
import {
  modifyAuthenticatorName,
  modifyPasswordAction,
  removeAuthenticatorAction
} from '@/actions/user'
import { TwiceConfirmation } from '@/components/confirmation'
import { EmptyPlaceholder } from '@/components/status'
import { Button } from '@/components/ui/button'
import { CloseButton } from '@/components/ui/close-button'
import { DialogRoot } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { toaster } from '@/components/ui/toaster'
import { Tooltip } from '@/components/ui/tooltip'
import { ResponseCode } from '@/enums/response'
import { useUserAuthenticatorsQuery } from '@/hooks/requests/user'
import { getFieldError } from '@/libs/validation/messages'
import { ChangePasswordSchema } from '@/libs/validation/user'
import { formatDateTime, newDayjs } from '@/utils/formatter'
import {
  DialogBody,
  DialogCloseTrigger,
  DialogContent,
  DialogHeader,
  Editable,
  Flex,
  Input
} from '@chakra-ui/react'
import { startRegistration } from '@simplewebauthn/browser'
import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/types'
import { useForm } from '@tanstack/react-form'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import { useCallback, useState, useTransition } from 'react'
import { HiShieldCheck } from 'react-icons/hi2'
import { BlockButtonSkeleton } from '../../_components/skeleton'

type ModalProps = {
  isOpen: boolean
  onClose: () => void
}

function EditableAuthenticatorName({
  name,
  credentialID,
  onSuccessfulChange
}: {
  name: string
  credentialID: string
  onSuccessfulChange?: () => void
}) {
  const [nameState, setNameState] = useState(name)
  const [preName, setPreName] = useState(name)

  if (preName !== name) {
    setPreName(name)
    setNameState(name)
  }

  const { executeAsync, isPending } = useAction(modifyAuthenticatorName, {
    onSuccess() {
      toaster.success({
        title: 'Passkey name changed.',
        description: 'Your passkey name has been changed.',
        duration: 5000
      })
      onSuccessfulChange?.()
    },
    onError({ error }) {
      setNameState(preName)
      toaster.error({
        title: 'Failed to change passkey name.',
        description: error.serverError?.message ?? 'Unknown error',
        duration: 5000
      })
    }
  })

  const onSubmit = useCallback(
    (nextName: string) => {
      if (nextName === preName) return
      void executeAsync({
        name: nextName,
        credentialID
      })
    },
    [credentialID, executeAsync, preName]
  )

  return (
    <Editable.Root
      as={Flex}
      defaultValue={name || 'Unnamed passkey'}
      m="0"
      p="0"
      onValueCommit={(details) => onSubmit(details.value)}
      value={nameState}
      disabled={isPending}
      onValueChange={(e) => setNameState(e.value)}
    >
      <Editable.Preview className="!py-0 !text-sm !font-medium !truncate" />
      <Editable.Input
        className="!text-xs !font-medium !truncate"
        px="1"
        py="0.5"
        outline="none"
      />
    </Editable.Root>
  )
}

function DeleteButton({
  credentialID,
  onSuccessfulDelete
}: {
  credentialID: string
  onSuccessfulDelete?: () => void
}) {
  const { executeAsync, isPending } = useAction(removeAuthenticatorAction, {
    onSuccess() {
      toaster.success({
        title: 'Passkey removed.',
        description: 'Your passkey has been removed.',
        duration: 5000
      })
      onSuccessfulDelete?.()
    },
    onError({ error }) {
      toaster.error({
        title: 'Failed to remove passkey.',
        description: error.serverError?.message ?? 'Unknown error',
        duration: 5000
      })
    }
  })

  return (
    <Button
      size="sm"
      loading={isPending}
      loadingText="Removing"
      disabled={isPending}
      onClick={() => void executeAsync({ credentialID })}
    >
      Remove
    </Button>
  )
}

export function ManagePasskeysModal({
  isOpen,
  onClose,
  userId
}: ModalProps & { userId?: string }) {
  const [finishTwiceConfirmation, setFinishTwiceConfirmation] = useState(false)
  const {
    data: authenticators,
    status: fetchAuthenticatorsStatus,
    isPending: isPendingAuthenticators,
    refetch: refetchAuthenticators
  } = useUserAuthenticatorsQuery(userId, {
    enabled: false
  })

  const onTwiceConfirmationSuccess = useCallback(() => {
    setFinishTwiceConfirmation(true)
    void refetchAuthenticators()
  }, [refetchAuthenticators])

  const [addAuthenticatorPending, startAddAuthenticatorTransition] =
    useTransition()

  const onAddAuthenticator = useCallback(() => {
    startAddAuthenticatorTransition(async () => {
      let options
      try {
        const result = await requestAddWebAuthnAction()
        if (result.status !== ResponseCode.OK)
          throw new Error(result.error || 'Unknown error')
        options = result.data
      } catch (e) {
        toaster.error({
          title: 'Failed to request challenge.',
          description: (e as Error).message,
          duration: 5000
        })
        return
      }

      let authResp
      try {
        authResp = await startRegistration(
          options as PublicKeyCredentialCreationOptionsJSON
        )
      } catch (e) {
        toaster.error({
          title: 'Failed to request authenticator.',
          description:
            e instanceof Error
              ? e.name === 'NotAllowedError'
                ? 'User cancelled or timeout'
                : e.message
              : 'Unknown error',
          duration: 5000
        })
        return
      }

      try {
        const result = await verifyAddWebAuthnAction({
          ctx: authResp
        })
        if (result.status !== ResponseCode.OK)
          throw new Error(result.error || 'Unknown error')
        toaster.success({
          title: 'Passkey added.',
          description: 'Your passkey has been added.',
          duration: 5000
        })
        void refetchAuthenticators()
      } catch (e) {
        toaster.error({
          title: 'Failed to add passkey.',
          description: (e as Error).message,
          duration: 5000
        })
      }
    })
  }, [refetchAuthenticators])

  return (
    <DialogRoot
      onOpenChange={(e) => {
        if (!e.open) onClose()
      }}
      open={isOpen}
      motionPreset="slide-in-bottom"
    >
      <DialogContent rounded="16px" py="5">
        <DialogHeader>Manage Passkeys</DialogHeader>
        <DialogCloseTrigger>
          <CloseButton />
        </DialogCloseTrigger>
        <DialogBody>
          {!finishTwiceConfirmation ? (
            <TwiceConfirmation
              purpose="manage_passkeys"
              onSuccess={onTwiceConfirmationSuccess}
            />
          ) : (
            <div className="flex flex-col gap-3">
              <Button
                width="100%"
                onClick={onAddAuthenticator}
                loading={addAuthenticatorPending}
                loadingText="Adding Passkey"
                disabled={addAuthenticatorPending}
              >
                Add Passkey
              </Button>
              {isPendingAuthenticators ? (
                <div className="flex mt-2 flex-col gap-4">
                  <BlockButtonSkeleton />
                  <BlockButtonSkeleton />
                  <BlockButtonSkeleton />
                </div>
              ) : fetchAuthenticatorsStatus === 'error' ? (
                'Error'
              ) : !authenticators || !authenticators.data?.length ? (
                <EmptyPlaceholder className="pb-10" text="No passkey found." />
              ) : (
                <div className="flex flex-col mt-2">
                  {authenticators.data.map((authenticator) => (
                    <div
                      key={authenticator.credentialID}
                      className="py-3 flex gap-4 w-full items-center"
                    >
                      <div className="flex flex-1 min-w-[33.6%] items-center gap-3">
                        <HiShieldCheck className="w-8 h-8" />
                        <div className="flex-1 flex flex-col gap-1">
                          <EditableAuthenticatorName
                            name={authenticator.name || 'Unnamed passkey'}
                            credentialID={authenticator.credentialID}
                            onSuccessfulChange={() =>
                              void refetchAuthenticators()
                            }
                          />
                          <Tooltip
                            content={`Created at: ${formatDateTime(
                              authenticator.createdAt
                            )}`}
                          >
                            <p className="text-xs">
                              Last used:{' '}
                              {newDayjs(authenticator.updatedAt).fromNow()}
                            </p>
                          </Tooltip>
                        </div>
                      </div>

                      <DeleteButton
                        credentialID={authenticator.credentialID}
                        onSuccessfulDelete={() => void refetchAuthenticators()}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogBody>
      </DialogContent>
    </DialogRoot>
  )
}

export function ChangePasswordModal({ isOpen, onClose }: ModalProps) {
  const t = useTranslations()
  const [finishTwiceConfirmation, setFinishTwiceConfirmation] = useState(false)

  const { executeAsync, isPending, result } = useAction(modifyPasswordAction, {
    onSuccess() {
      toaster.success({
        title: 'Password changed.',
        description: 'Your password has been changed.',
        duration: 5000
      })
      onClose()
    },
    onError({ error }) {
      toaster.error({
        title: 'Failed to change password.',
        description: error.serverError?.message ?? 'Unknown error',
        duration: 5000
      })
    }
  })

  const form = useForm({
    defaultValues: {
      password: '',
      password_confirmation: ''
    },
    validators: {
      onSubmit: ChangePasswordSchema
    },
    onSubmit: async ({ value }) => {
      await executeAsync(value)
    }
  })

  const serverFieldErrors = result.validationErrors?.fieldErrors

  return (
    <DialogRoot
      onOpenChange={(e) => {
        if (!e.open) onClose()
      }}
      open={isOpen}
      motionPreset="slide-in-bottom"
    >
      <DialogContent rounded="16px" py="5">
        <DialogHeader>Change Password</DialogHeader>
        <DialogCloseTrigger>
          <CloseButton />
        </DialogCloseTrigger>
        <DialogBody pt="0">
          {!finishTwiceConfirmation ? (
            <TwiceConfirmation
              purpose="modify_password"
              onSuccess={() => setFinishTwiceConfirmation(true)}
            />
          ) : (
            <form
              className="flex flex-col gap-3"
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
                    <Field
                      invalid={!!errorText}
                      label="New password"
                      errorText={errorText}
                    >
                      <Input
                        type="password"
                        placeholder="New password"
                        name={field.name}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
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
                    <Field
                      invalid={!!errorText}
                      label="Confirm password"
                      errorText={errorText}
                    >
                      <Input
                        type="password"
                        placeholder="Confirm new password"
                        name={field.name}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                    </Field>
                  )
                }}
              </form.Field>

              <form.Subscribe selector={(state) => state.isSubmitting}>
                {(isSubmitting) => {
                  const loading = isSubmitting || isPending
                  return (
                    <Button
                      className="mt-3"
                      type="submit"
                      loading={loading}
                      loadingText="Applying"
                      disabled={loading}
                    >
                      Apply
                    </Button>
                  )
                }}
              </form.Subscribe>
            </form>
          )}
        </DialogBody>
      </DialogContent>
    </DialogRoot>
  )
}
