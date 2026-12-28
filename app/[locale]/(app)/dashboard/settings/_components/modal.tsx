'use client'

import { modifyPasswordAction } from '@/actions/user'
import { TwiceConfirmation } from '@/components/confirmation'
import { EmptyPlaceholder } from '@/components/status'
import { Button } from '@/components/ui/button'
import { CloseButton } from '@/components/ui/close-button'
import { DialogRoot } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { toaster } from '@/components/ui/toaster'
import { Tooltip } from '@/components/ui/tooltip'
import { authClient } from '@/libs/auth/client'
import type { SafePasskeyDTO } from '@/libs/dal/user'
import { getFieldError } from '@/libs/validation/messages'
import { ChangePasswordSchema } from '@/libs/validation/user'
import { formatDateTime, formatRelativeTime } from '@/utils/formatter'
import {
  DialogBody,
  DialogCloseTrigger,
  DialogContent,
  DialogHeader,
  Editable,
  Flex,
  Input
} from '@chakra-ui/react'
import { useForm } from '@tanstack/react-form'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import { useRouter } from 'next/navigation'
import {
  Suspense,
  use,
  useCallback,
  useOptimistic,
  useState,
  useTransition
} from 'react'
import { HiShieldCheck } from 'react-icons/hi2'
import { BlockButtonSkeleton } from '../../_components/skeleton'

type ModalProps = {
  isOpen: boolean
  onClose: () => void
  userEmail: string
}

type OptimisticPasskeyAction =
  { type: 'rename'; id: string; name: string } | { type: 'delete'; id: string }

function reduceOptimisticPasskeys(
  state: SafePasskeyDTO[],
  action: OptimisticPasskeyAction
): SafePasskeyDTO[] {
  switch (action.type) {
    case 'rename':
      return state.map((item) =>
        item.id === action.id ? { ...item, name: action.name } : item
      )
    case 'delete':
      return state.filter((item) => item.id !== action.id)
  }
}

function EditablePasskeyName({
  passkey,
  onRename
}: {
  passkey: SafePasskeyDTO
  onRename: (id: string, nextName: string) => void
}) {
  const displayName = passkey.name || 'Unnamed passkey'
  const [nameState, setNameState] = useState(displayName)
  const [prevSynced, setPrevSynced] = useState(displayName)

  if (prevSynced !== displayName) {
    setPrevSynced(displayName)
    setNameState(displayName)
  }

  return (
    <Editable.Root
      as={Flex}
      defaultValue={displayName}
      m="0"
      p="0"
      onValueCommit={(details) => {
        const trimmed = details.value.trim()
        if (!trimmed || trimmed === prevSynced) {
          setNameState(prevSynced)
          return
        }
        onRename(passkey.id, trimmed)
      }}
      value={nameState}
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

function PasskeysListContent({
  passkeysPromise
}: {
  passkeysPromise: Promise<SafePasskeyDTO[]>
}) {
  const router = useRouter()
  const passkeys = use(passkeysPromise)
  const [optimisticPasskeys, applyOptimistic] = useOptimistic(
    passkeys,
    reduceOptimisticPasskeys
  )
  const [isMutating, startTransition] = useTransition()
  const [adding, setAdding] = useState(false)

  const onAddPasskey = useCallback(async () => {
    setAdding(true)
    try {
      const res = await authClient.passkey.addPasskey()
      if (res?.error) {
        toaster.error({
          title: 'Failed to add passkey.',
          description: res.error.message ?? 'Unknown error',
          duration: 5000
        })
        return
      }
      toaster.success({
        title: 'Passkey added.',
        description: 'Your passkey has been added.',
        duration: 5000
      })
      router.refresh()
    } finally {
      setAdding(false)
    }
  }, [router])

  const onRename = useCallback(
    (id: string, nextName: string) => {
      startTransition(async () => {
        applyOptimistic({ type: 'rename', id, name: nextName })
        const res = await authClient.passkey.updatePasskey({
          id,
          name: nextName
        })
        if (res?.error) {
          toaster.error({
            title: 'Failed to change passkey name.',
            description: res.error.message ?? 'Unknown error',
            duration: 5000
          })
          return
        }
        toaster.success({
          title: 'Passkey name changed.',
          description: 'Your passkey name has been changed.',
          duration: 5000
        })
        router.refresh()
      })
    },
    [applyOptimistic, router]
  )

  const onDelete = useCallback(
    (id: string) => {
      startTransition(async () => {
        applyOptimistic({ type: 'delete', id })
        const res = await authClient.passkey.deletePasskey({ id })
        if (res?.error) {
          toaster.error({
            title: 'Failed to remove passkey.',
            description: res.error.message ?? 'Unknown error',
            duration: 5000
          })
          return
        }
        toaster.success({
          title: 'Passkey removed.',
          description: 'Your passkey has been removed.',
          duration: 5000
        })
        router.refresh()
      })
    },
    [applyOptimistic, router]
  )

  return (
    <div className="flex flex-col gap-3">
      <Button
        width="100%"
        colorPalette="teal"
        variant="solid"
        rounded="lg"
        onClick={() => void onAddPasskey()}
        loading={adding}
        loadingText="Adding Passkey"
        disabled={adding}
      >
        Add Passkey
      </Button>
      {!optimisticPasskeys.length ? (
        <EmptyPlaceholder className="pb-10" text="No passkey found." />
      ) : (
        <div className="flex flex-col mt-2">
          {optimisticPasskeys.map((passkey) => (
            <div
              key={passkey.id}
              className="py-3 flex gap-4 w-full items-center"
            >
              <div className="flex flex-1 min-w-[33.6%] items-center gap-3">
                <HiShieldCheck className="w-8 h-8" />
                <div className="flex-1 flex flex-col gap-1">
                  <EditablePasskeyName passkey={passkey} onRename={onRename} />
                  <Tooltip
                    content={`Created at: ${formatDateTime(passkey.createdAt)}`}
                  >
                    <p className="text-xs">
                      Added: {formatRelativeTime(passkey.createdAt)}
                    </p>
                  </Tooltip>
                </div>
              </div>

              <Button
                size="sm"
                variant="outline"
                colorPalette="red"
                rounded="lg"
                loading={isMutating}
                loadingText="Removing"
                disabled={isMutating}
                onClick={() => onDelete(passkey.id)}
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function ManagePasskeysModal({
  isOpen,
  onClose,
  userEmail,
  passkeysPromise
}: ModalProps & { passkeysPromise: Promise<SafePasskeyDTO[]> }) {
  const [finishTwiceConfirmation, setFinishTwiceConfirmation] = useState(false)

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
              userEmail={userEmail}
              onSuccess={() => setFinishTwiceConfirmation(true)}
            />
          ) : (
            <Suspense
              fallback={
                <div className="flex mt-2 flex-col gap-4">
                  <BlockButtonSkeleton />
                  <BlockButtonSkeleton />
                  <BlockButtonSkeleton />
                </div>
              }
            >
              <PasskeysListContent passkeysPromise={passkeysPromise} />
            </Suspense>
          )}
        </DialogBody>
      </DialogContent>
    </DialogRoot>
  )
}

export function ChangePasswordModal({
  isOpen,
  onClose,
  userEmail
}: ModalProps) {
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
              userEmail={userEmail}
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
                      colorPalette="teal"
                      variant="solid"
                      rounded="lg"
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
