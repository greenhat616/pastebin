'use client'
import { toaster } from '@/components/ui/toaster'
import { Button, useDisclosure } from '@chakra-ui/react'
import { useCallback } from 'react'
import { CreateSnippetModal } from './modal'

export type AddButtonProps = {
  username?: string
}

export function AddButton({ username }: AddButtonProps) {
  const { open, onOpen, onClose } = useDisclosure()
  const onSuccess = useCallback(
    (pasteID: string) => {
      toaster.create({
        title: 'Snippet created',
        description: `Your snippet has been created successfully. You can view it at ${pasteID}`,
        type: 'success',
        duration: 5000
      })
      onClose()
    },
    [onClose]
  )
  return (
    <div>
      <Button colorPalette="teal" variant="solid" rounded="lg" onClick={onOpen}>
        Create snippet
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
