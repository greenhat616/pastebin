import type { ReactNode } from 'react'

export type CommentProviderId =
  'builtin' | 'artalk' | 'giscus' | 'custom' | 'none'

export interface CommentCapabilities {
  readonly supportsThreads: boolean
  readonly supportsMentions: boolean
  readonly supportsNotifications: boolean
  readonly supportsMarkdownWysiwyg: boolean
  readonly supportsFileAnchor: boolean
  readonly supportsLineComments: boolean
  readonly supportsResolveThread: boolean
}

export interface CommentableFileSummary {
  fileId?: string
  filename: string
  syntax: string
}

/** 传给 CommentsSlot 的公共上下文：不含任何当前登录用户 PII（email / role） */
export interface CommentsSlotProps {
  pasteId: string
  pasteTitle: string
  currentRevision: number
  files: CommentableFileSummary[]
  locale: string
}

export interface CommentProviderAdapter<
  TPublicConfig = Record<string, unknown>
> {
  readonly id: CommentProviderId
  readonly displayName: string
  readonly capabilities: CommentCapabilities
  /** 仅返回显式白名单化的前端安全配置；缺失必填项时返回 null 优雅降级 */
  resolvePublicConfig(): TPublicConfig | null
  /** RSC 挂载入口，位于 /v/[cuid] 代码工作台下方独立 <Suspense> 内 */
  renderSlot(props: CommentsSlotProps): Promise<ReactNode> | ReactNode
}

export interface FileAnchor {
  targetFileId: string | null
  targetFilename: string | null
  targetRevision: number | null
}
export interface LineRange {
  lineStart: number
  lineEnd: number
}
export interface CommentAnchor extends FileAnchor {
  lineStart: number | null
  lineEnd: number | null
  lineSide: string | null
  anchorSnippet: string | null
}
export interface CommentItem extends CommentAnchor {
  mappedLine?: LineRange & { revision: number }
  snippetHtml?: string
  resolved: boolean
  canResolve: boolean
  id: string
  parentId: string | null
  replyName: string | null
  name: string
  avatarUrl: string | null
  mine: boolean
  author: boolean
  html: string
  content: string
  mentions: string[]
  version: number
  createdAt: string
  edited: boolean
}
export interface Candidate {
  userId: string
  displayName: string
  shortPublicId: string
  roleTag: 'author' | 'participant'
  avatarUrl: string | null
}
