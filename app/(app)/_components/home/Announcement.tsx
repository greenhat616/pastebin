'use client'

import { Alert } from '@/components/ui/alert'
import { useDisclosure } from '@chakra-ui/react'
import { useSelectedLayoutSegment } from 'next/navigation'
import { useRouter } from '@/libs/navigation'
import { useEffect } from 'react'

// Next retains the shared layout during client navigation. Load its public
// slot when leaving a session that began directly on an admin URL.
export function DeferredAnnouncement() {
  const segment = useSelectedLayoutSegment()
  const router = useRouter()
  useEffect(() => {
    if (segment !== 'admin') router.refresh()
  }, [segment, router])
  return null
}

export type AnnouncementProps = {
  title?: string
  description?: string
  status?: 'info' | 'warning' | 'success' | 'error'
  closable?: boolean
  preview?: boolean
}

export default function Announcement({
  title,
  description,
  status = 'info',
  closable = true,
  preview = false
}: AnnouncementProps) {
  const { open: isVisible, onClose } = useDisclosure({ defaultOpen: true })

  const segment = useSelectedLayoutSegment()
  if (
    (!preview && segment === 'admin') ||
    !isVisible ||
    (!title && !description)
  ) {
    return null
  }

  return (
    <Alert
      className="w-full mb-5 whitespace-pre-wrap wrap-anywhere"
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
