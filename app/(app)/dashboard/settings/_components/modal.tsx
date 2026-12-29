'use client'

import { modifyPasswordAction } from '@/actions/user'
import { TwiceConfirmation } from '@/components/confirmation'
import { EmptyPlaceholder } from '@/components/status'
import { Button } from '@/components/ui/button'
import {
  DialogBody,
  DialogCloseTrigger,
  DialogContent,
  DialogHeader,
  DialogRoot,
  DialogTitle
} from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { toaster } from '@/components/ui/toaster'
import { Tooltip } from '@/components/ui/tooltip'
import { authClient } from '@/libs/auth/client'
import type { SafePasskeyDTO } from '@/libs/dal/user'
import {
  MOTION_EASE,
  MOTION_ENTER,
  MOTION_EXIT,
  MOTION_SPRING
} from '@/libs/motion'
import { getFieldError } from '@/libs/validation/messages'
import { ChangePasswordSchema } from '@/libs/validation/user'
import { formatDateTime, formatRelativeTime } from '@/utils/formatter'
import { Editable, Flex, Input, Text } from '@chakra-ui/react'
import { useForm } from '@tanstack/react-form'
import { AnimatePresence, m } from 'motion/react'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import { useRouter } from 'next/navigation'
import {
  Suspense,
  use,
  useCallback,
  useEffect,
  useOptimistic,
  useRef,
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
  const t = useTranslations('dashboard.settings.modals.passkeys')
  const displayName = passkey.name || t('unnamed')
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
        rounded="sm"
        focusVisibleRing="inside"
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
  const t = useTranslations('dashboard.settings.modals.passkeys')
  const tErrors = useTranslations('errors')
  const passkeys = use(passkeysPromise)
  const [optimisticPasskeys, applyOptimistic] = useOptimistic(
    passkeys,
    reduceOptimisticPasskeys
  )
  const [isMutating, startTransition] = useTransition()
  const [settledRowIds, setSettledRowIds] = useState<ReadonlySet<string>>(
    () => new Set(passkeys.map((item) => item.id))
  )
  const [adding, setAdding] = useState(false)
  const [renameFlash, setRenameFlash] = useState<{
    id: string
    seq: number
  } | null>(null)
  const renameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (renameTimerRef.current) clearTimeout(renameTimerRef.current)
    }
  }, [])

  const onAddPasskey = useCallback(async () => {
    setAdding(true)
    try {
      const res = await authClient.passkey.addPasskey()
      if (res?.error) {
        toaster.error({
          title: t('toast.add_failed'),
          description: res.error.message ?? tErrors('operation_failed'),
          duration: 5000
        })
        return
      }
      toaster.success({
        title: t('toast.added_title'),
        description: t('toast.added_description'),
        duration: 5000
      })
      router.refresh()
    } finally {
      setAdding(false)
    }
  }, [router, t, tErrors])

  const onRename = useCallback(
    (id: string, nextName: string) => {
      setRenameFlash((prev) => ({ id, seq: (prev?.seq ?? 0) + 1 }))
      if (renameTimerRef.current) clearTimeout(renameTimerRef.current)
      renameTimerRef.current = setTimeout(() => setRenameFlash(null), 350)

      startTransition(async () => {
        applyOptimistic({ type: 'rename', id, name: nextName })
        const res = await authClient.passkey.updatePasskey({
          id,
          name: nextName
        })
        if (res?.error) {
          toaster.error({
            title: t('toast.rename_failed'),
            description: res.error.message ?? tErrors('operation_failed'),
            duration: 5000
          })
          return
        }
        toaster.success({
          title: t('toast.renamed_title'),
          description: t('toast.renamed_description'),
          duration: 5000
        })
        router.refresh()
      })
    },
    [applyOptimistic, router, t, tErrors]
  )

  const onDelete = useCallback(
    (id: string) => {
      startTransition(async () => {
        applyOptimistic({ type: 'delete', id })
        const res = await authClient.passkey.deletePasskey({ id })
        if (res?.error) {
          toaster.error({
            title: t('toast.remove_failed'),
            description: res.error.message ?? tErrors('operation_failed'),
            duration: 5000
          })
          return
        }
        toaster.success({
          title: t('toast.removed_title'),
          description: t('toast.removed_description'),
          duration: 5000
        })
        router.refresh()
      })
    },
    [applyOptimistic, router, t, tErrors]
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
        loadingText={t('adding')}
        disabled={adding}
      >
        {t('add')}
      </Button>
      <div
        className={
          optimisticPasskeys.length
            ? 'flex flex-col mt-2 -mx-2'
            : 'flex flex-col -mx-2'
        }
      >
        <AnimatePresence initial={false}>
          {optimisticPasskeys.map((passkey) => {
            const isHighlighted = renameFlash?.id === passkey.id
            const isRowSettled = settledRowIds.has(passkey.id)
            return (
              <m.div
                key={passkey.id}
                layout="position"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{
                  opacity: 0,
                  height: 0,
                  transition: MOTION_EXIT
                }}
                transition={{
                  opacity: MOTION_ENTER,
                  height: MOTION_ENTER,
                  layout: MOTION_SPRING
                }}
                onAnimationComplete={() => {
                  setSettledRowIds((prev) => {
                    if (prev.has(passkey.id)) return prev
                    const next = new Set(prev)
                    next.add(passkey.id)
                    return next
                  })
                }}
                style={{ overflow: isRowSettled ? 'visible' : 'hidden' }}
              >
                <div
                  className="relative px-2 py-3 flex gap-4 w-full items-center"
                  data-testid={`passkey-row-${passkey.id}`}
                  data-renamed={isHighlighted ? 'true' : undefined}
                >
                  <AnimatePresence>
                    {isHighlighted && (
                      <m.span
                        key={renameFlash.seq}
                        aria-hidden="true"
                        initial={{ opacity: 0.85 }}
                        animate={{ opacity: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.35, ease: MOTION_EASE }}
                        style={{
                          position: 'absolute',
                          inset: '2px 0',
                          borderRadius: 'var(--chakra-radii-lg)',
                          backgroundColor: 'var(--chakra-colors-teal-subtle)',
                          pointerEvents: 'none'
                        }}
                      />
                    )}
                  </AnimatePresence>
                  <div className="relative z-[1] flex flex-1 min-w-[33.6%] items-center gap-3">
                    <Flex
                      align="center"
                      justify="center"
                      boxSize="9"
                      rounded="full"
                      bg="teal.subtle"
                      color="teal.fg"
                      flexShrink={0}
                    >
                      <HiShieldCheck className="w-5 h-5" aria-hidden="true" />
                    </Flex>
                    <div className="flex-1 flex flex-col gap-1">
                      <EditablePasskeyName
                        passkey={passkey}
                        onRename={onRename}
                      />
                      <Tooltip
                        content={t('created_at', {
                          time: formatDateTime(passkey.createdAt)
                        })}
                      >
                        <Text fontSize="xs" color="fg.muted">
                          {t('added_at', {
                            time: formatRelativeTime(passkey.createdAt)
                          })}
                        </Text>
                      </Tooltip>
                    </div>
                  </div>

                  <Button
                    position="relative"
                    zIndex={1}
                    size="sm"
                    variant="outline"
                    colorPalette="red"
                    rounded="lg"
                    focusVisibleRing="inside"
                    loading={isMutating}
                    loadingText={t('removing')}
                    disabled={isMutating}
                    onClick={() => onDelete(passkey.id)}
                  >
                    {t('remove')}
                  </Button>
                </div>
              </m.div>
            )
          })}
        </AnimatePresence>
      </div>
      {!optimisticPasskeys.length && (
        <EmptyPlaceholder className="pb-10" text={t('empty')} />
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
  const t = useTranslations('dashboard.settings.modals.passkeys')
  const [challengeActive, setChallengeActive] = useState(false)
  const [finishTwiceConfirmation, setFinishTwiceConfirmation] = useState(false)

  return (
    <DialogRoot
      trapFocus={!challengeActive}
      modal={!challengeActive}
      closeOnInteractOutside={!challengeActive}
      onOpenChange={(e) => {
        if (!e.open) onClose()
      }}
      open={isOpen}
      placement="center"
      motionPreset="slide-in-bottom"
    >
      <DialogContent
        bg="bg.panel"
        borderWidth="1px"
        borderColor="border"
        rounded="xl"
        shadow="xl"
      >
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
        </DialogHeader>
        <DialogCloseTrigger />
        <DialogBody>
          {!finishTwiceConfirmation ? (
            <TwiceConfirmation
              onChallengeActive={setChallengeActive}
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
  const tModal = useTranslations('dashboard.settings.modals.change_password')
  const [challengeActive, setChallengeActive] = useState(false)
  const [finishTwiceConfirmation, setFinishTwiceConfirmation] = useState(false)

  const { executeAsync, isPending, result } = useAction(modifyPasswordAction, {
    onSuccess() {
      toaster.success({
        title: tModal('toast.success_title'),
        description: tModal('toast.success_description'),
        duration: 5000
      })
      onClose()
    },
    onError({ error }) {
      toaster.error({
        title: tModal('toast.failed_title'),
        description: error.serverError?.message ?? t('errors.operation_failed'),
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
      trapFocus={!challengeActive}
      modal={!challengeActive}
      closeOnInteractOutside={!challengeActive}
      onOpenChange={(e) => {
        if (!e.open) onClose()
      }}
      open={isOpen}
      placement="center"
      motionPreset="slide-in-bottom"
    >
      <DialogContent
        bg="bg.panel"
        borderWidth="1px"
        borderColor="border"
        rounded="xl"
        shadow="xl"
      >
        <DialogHeader>
          <DialogTitle>{tModal('title')}</DialogTitle>
        </DialogHeader>
        <DialogCloseTrigger />
        <DialogBody pt="0">
          {!finishTwiceConfirmation ? (
            <TwiceConfirmation
              onChallengeActive={setChallengeActive}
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
                      label={tModal('new_password_label')}
                      errorText={errorText}
                    >
                      <Input
                        type="password"
                        h="10"
                        bg="bg.canvas"
                        borderColor="border"
                        rounded="lg"
                        placeholder={tModal('new_password_placeholder')}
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
                      label={tModal('confirm_password_label')}
                      errorText={errorText}
                    >
                      <Input
                        type="password"
                        h="10"
                        bg="bg.canvas"
                        borderColor="border"
                        rounded="lg"
                        placeholder={tModal('confirm_password_placeholder')}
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
                      loadingText={tModal('applying')}
                      disabled={loading}
                    >
                      {tModal('apply')}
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
