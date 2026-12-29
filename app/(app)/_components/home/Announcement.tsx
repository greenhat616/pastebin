'use client'

import { Alert } from '@/components/ui/alert'
import { useDisclosure } from '@chakra-ui/react'

export type AnnouncementProps = {
  title?: string
  description?: string
  status?: 'info' | 'warning' | 'success' | 'error'
  closable?: boolean
}

export default function Announcement({
  title,
  description,
  status = 'info',
  closable = true
}: AnnouncementProps) {
  const { open: isVisible, onClose } = useDisclosure({ defaultOpen: true })

  if (!isVisible || (!title && !description)) {
    return null
  }

  return (
    <Alert
      className="w-full"
      rounded="xl"
      variant="subtle"
      status={status}
      title={title}
      closable={closable}
      onClose={onClose}
    >
      {description}
    </Alert>
  )
}
