'use client'

import { linkAccountAction, unlinkAccountAction } from '@/actions/user'
import { TwiceConfirmation } from '@/components/confirmation'
import { Button } from '@/components/ui/button'
import { CloseButton } from '@/components/ui/close-button'
import {
  DialogBody,
  DialogCloseTrigger,
  DialogContent,
  DialogHeader,
  DialogRoot
} from '@/components/ui/dialog'
import { toaster } from '@/components/ui/toaster'
import type { SupportedOAuthProvider } from '@/libs/validation/user'
import { useAction } from 'next-safe-action/hooks'
import { useRouter } from 'next/navigation'
import { useCallback, useState, type ReactNode } from 'react'

export type SSO = {
  id: SupportedOAuthProvider
  name: string
  icon: ReactNode
} & {
  connected: boolean
}

export function SSOButton({ sso }: { sso: SSO }) {
  const router = useRouter()
  const [confirmOpen, setConfirmOpen] = useState(false)

  const { executeAsync: executeLink, isPending: isLinking } = useAction(
    linkAccountAction,
    {
      onSuccess({ data }) {
        if (data?.url) {
          window.location.assign(data.url)
        }
      },
      onError({ error }) {
        toaster.create({
          title: 'Link account failed.',
          description: error.serverError?.message ?? 'Unknown error',
          type: 'error',
          duration: 5000
        })
      }
    }
  )

  const { executeAsync: executeUnlink, isPending: isUnlinking } = useAction(
    unlinkAccountAction,
    {
      onSuccess() {
        setConfirmOpen(false)
        toaster.create({
          title: 'Account unlinked.',
          type: 'success',
          duration: 5000
        })
        router.refresh()
      },
      onError({ error }) {
        toaster.create({
          title: 'Unlink account failed.',
          description: error.serverError?.message ?? 'Unknown error',
          type: 'error',
          duration: 5000
        })
      }
    }
  )

  const onLink = useCallback(() => {
    void executeLink({ providerID: sso.id })
  }, [executeLink, sso.id])

  const onUnlinkConfirmed = useCallback(() => {
    void executeUnlink({ providerID: sso.id })
  }, [executeUnlink, sso.id])

  const pending = isLinking || isUnlinking
  const text = `${sso.connected ? 'Unlink' : 'Link'} ${sso.name}`

  return (
    <>
      <Button
        loading={pending}
        disabled={pending}
        loadingText={text}
        colorScheme={sso.connected ? 'blue' : 'gray'}
        className="flex gap-3"
        onClick={sso.connected ? () => setConfirmOpen(true) : onLink}
      >
        {sso.icon} {text}
      </Button>

      {sso.connected && (
        <DialogRoot
          open={confirmOpen}
          onOpenChange={(e) => {
            if (!e.open) setConfirmOpen(false)
          }}
          motionPreset="slide-in-bottom"
        >
          <DialogContent rounded="16px" py="5">
            <DialogHeader>Unlink {sso.name}</DialogHeader>
            <DialogCloseTrigger>
              <CloseButton />
            </DialogCloseTrigger>
            <DialogBody>
              <TwiceConfirmation
                purpose="unlink_account"
                onSuccess={onUnlinkConfirmed}
              />
            </DialogBody>
          </DialogContent>
        </DialogRoot>
      )}
    </>
  )
}
