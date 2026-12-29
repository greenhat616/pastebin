'use client'

import { TwiceConfirmation } from '@/components/confirmation'
import { Button } from '@/components/ui/button'
import {
  DialogBody,
  DialogCloseTrigger,
  DialogContent,
  DialogHeader,
  DialogRoot,
  DialogTitle
} from '@/components/ui/dialog'
import { toaster } from '@/components/ui/toaster'
import { authClient } from '@/libs/auth/client'
import type { SupportedOAuthProvider } from '@/libs/validation/user'
import { Badge, Flex } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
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
  const t = useTranslations('dashboard.settings.sso')
  const [challengeActive, setChallengeActive] = useState(false)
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
          title: t('link_failed'),
          description: res.error.message ?? 'Unknown error',
          type: 'error',
          duration: 5000
        })
      }
    } finally {
      setPending(false)
    }
  }, [sso.id, t])

  const onUnlinkConfirmed = useCallback(async () => {
    if (!sso.linkedAccountId) return
    setPending(true)
    try {
      const res = await authClient.unlinkAccount({
        accountId: sso.linkedAccountId
      })
      if (res?.error) {
        toaster.create({
          title: t('unlink_failed'),
          description: res.error.message ?? 'Unknown error',
          type: 'error',
          duration: 5000
        })
        return
      }
      setConfirmOpen(false)
      toaster.create({
        title: t('unlinked_success'),
        type: 'success',
        duration: 5000
      })
      router.refresh()
    } finally {
      setPending(false)
    }
  }, [router, sso.linkedAccountId, t])

  const text = sso.connected
    ? t('unlink_provider', { provider: sso.name })
    : t('link_provider', { provider: sso.name })

  return (
    <>
      <Button
        type="button"
        variant="outline"
        colorPalette="gray"
        w="full"
        h="10"
        px="3.5"
        rounded="lg"
        justifyContent="space-between"
        fontWeight="medium"
        borderColor="border"
        loading={pending}
        disabled={pending}
        loadingText={text}
        _hover={
          sso.connected
            ? {
                bg: 'bg.error',
                borderColor: 'border.error',
                color: 'fg.error'
              }
            : {
                bg: 'teal.subtle',
                borderColor: 'teal.muted',
                color: 'teal.fg'
              }
        }
        onClick={
          sso.connected ? () => setConfirmOpen(true) : () => void onLink()
        }
      >
        <Flex align="center" gap="2.5">
          {sso.icon}
          <span>{text}</span>
        </Flex>
        <Badge
          variant="subtle"
          colorPalette={sso.connected ? 'teal' : 'gray'}
          rounded="md"
          size="sm"
        >
          {sso.connected ? t('linked') : t('unlinked')}
        </Badge>
      </Button>

      {sso.connected && (
        <DialogRoot
          trapFocus={!challengeActive}
          modal={!challengeActive}
          closeOnInteractOutside={!challengeActive}
          open={confirmOpen}
          onOpenChange={(e) => {
            if (!e.open) setConfirmOpen(false)
          }}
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
              <DialogTitle>
                {t('unlink_dialog_title', { provider: sso.name })}
              </DialogTitle>
            </DialogHeader>
            <DialogCloseTrigger />
            <DialogBody>
              <TwiceConfirmation
                onChallengeActive={setChallengeActive}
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
