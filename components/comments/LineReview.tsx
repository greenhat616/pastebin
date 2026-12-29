'use client'

import { lineThreads, type LineThread } from '@/libs/comments/lines'
import type { CommentItem } from '@/libs/comments/types'
import type { DiffFile } from '@/libs/diff'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react'

type DiscussionData = { items: CommentItem[]; signedIn: boolean }
type Jump = { threadId: string; commentId: string }
export type Review = {
  pasteId: string
  revision: number
  signedIn: boolean
  threads: Map<string, LineThread>
  publish: (data: DiscussionData | undefined) => void
  jump: (item: CommentItem) => void
  target?: Jump
}
const Context = createContext<Review | null>(null)
export const useLineReview = () => useContext(Context)

// The discussion streams independently under Suspense. Publish the same
// viewer-scoped result to the code view without delaying the initial code.
export default function LineReview({
  pasteId,
  files,
  revision,
  history,
  children
}: {
  pasteId: string
  files: DiffFile[]
  revision: number
  history: { version: number; files: DiffFile[] }[]
  children: ReactNode
}) {
  const [data, publish] = useState<DiscussionData>()
  const [target, setTarget] = useState<Jump>()
  const threads = useMemo(
    () => lineThreads(data?.items ?? [], files, revision, history),
    [data, files, revision, history]
  )
  const jump = useCallback((item: CommentItem) => {
    setTarget({ threadId: item.parentId ?? item.id, commentId: item.id })
  }, [])
  useEffect(() => {
    if (!target) return
    const timer = setTimeout(() => setTarget(undefined), 1200)
    return () => clearTimeout(timer)
  }, [target])
  return (
    <Context.Provider
      value={{
        pasteId,
        revision,
        threads,
        signedIn: !!data?.signedIn,
        publish,
        jump,
        target
      }}
    >
      {children}
    </Context.Provider>
  )
}
