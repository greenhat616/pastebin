'use client'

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
import { authClient } from '@/libs/auth/client'
import type { SupportedOAuthProvider } from '@/libs/validation/user'
import { useRouter } from 'next/navigation'
import { useCallback, useState, type ReactNode } from 'react'

export type SSO = {
  id: SupportedOAuthProvider
  name: string
  icon: ReactNode
} & {
  connected: boolean
  linkedAccountId?: string
}

export function SSOButton({ sso, userEmail }: { sso: SSO; userEmail: string }) {
  const router = useRouter()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [pending, setPending] = useState(false)

  const onLink = useCallback(async () => {
    setPending(true)
    try {
      const res = await authClient.linkSocial({
        provider: sso.id,
        callbackURL: '/dashboard/settings'
      })
      if (res?.error) {
        toaster.create({
          title: 'Link account failed.',
          description: res.error.message ?? 'Unknown error',
          type: 'error',
          duration: 5000
        })
      }
    } finally {
      setPending(false)
    }
  }, [sso.id])

  const onUnlinkConfirmed = useCallback(async () => {
    if (!sso.linkedAccountId) return
    setPending(true)
    try {
      const res = await authClient.unlinkAccount({
        accountId: sso.linkedAccountId
      })
      if (res?.error) {
        toaster.create({
          title: 'Unlink account failed.',
          description: res.error.message ?? 'Unknown error',
          type: 'error',
          duration: 5000
        })
        return
      }
      setConfirmOpen(false)
      toaster.create({
        title: 'Account unlinked.',
        type: 'success',
        duration: 5000
      })
      router.refresh()
    } finally {
      setPending(false)
    }
  }, [router, sso.linkedAccountId])

  const text = `${sso.connected ? 'Unlink' : 'Link'} ${sso.name}`

  return (
    <>
      <Button
        loading={pending}
        disabled={pending}
        loadingText={text}
        colorScheme={sso.connected ? 'blue' : 'gray'}
        className="flex gap-3"
        onClick={
          sso.connected ? () => setConfirmOpen(true) : () => void onLink()
        }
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
                userEmail={userEmail}
                onSuccess={() => void onUnlinkConfirmed()}
              />
            </DialogBody>
          </DialogContent>
        </DialogRoot>
      )}
    </>
  )
}
