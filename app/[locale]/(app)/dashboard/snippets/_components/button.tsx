'use client'

import { toaster } from '@/components/ui/toaster'
import { Button, useDisclosure } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useCallback } from 'react'
import { CreateSnippetModal } from './modal'

export type AddButtonProps = {
  username?: string
}

export function AddButton({ username }: AddButtonProps) {
  const { open, onOpen, onClose } = useDisclosure()
  const router = useRouter()
  const t = useTranslations('dashboard.snippets')

  const onSuccess = useCallback(
    (pasteID: string) => {
      toaster.create({
        title: t('toast.created_title'),
        description: t('toast.created_desc', { id: pasteID }),
        type: 'success',
        duration: 5000
      })
      onClose()
      router.refresh()
    },
    [onClose, router, t]
  )

  return (
    <div>
      <Button colorPalette="teal" variant="solid" rounded="lg" onClick={onOpen}>
        {t('create_button')}
      </Button>
      <CreateSnippetModal
        open={open}
        onClose={onClose}
        onSuccess={onSuccess}
        nickname={username}
      />
    </div>
  )
}
