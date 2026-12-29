'use client'

import { CreateNormalSnippet } from '@/components/form'
import type { WorkbenchMode } from '@/libs/draft'

export function CreateSnippetForm({
  nickname,
  isAuthenticated = false,
  initialMode = 'quick',
  className
}: {
  nickname?: string
  isAuthenticated?: boolean
  initialMode?: WorkbenchMode
  className?: string
}) {
  return (
    <CreateNormalSnippet
      className={className}
      defaultNickname={nickname}
      isAuthenticated={isAuthenticated}
      initialMode={initialMode}
    />
  )
}
