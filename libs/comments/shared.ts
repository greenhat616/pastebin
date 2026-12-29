import type { CommentableFileSummary, FileAnchor } from './types'

export const MAX_LINE_SPAN = 50
export const MAX_COMMENT_LENGTH = 10000

export function publicName(user: { id: string; name: string | null }) {
  return user.name?.trim() && !user.name.includes('@')
    ? user.name.trim()
    : 'User-' + user.id.slice(-4)
}

export function mentionToken(name: string, id: string) {
  return '@' + name.replace(/[^\p{L}\p{M}\p{N}-]+/gu, '-') + '#' + id.slice(-4)
}

export const emoji = {
  smile: '😄',
  heart: '❤️',
  rocket: '🚀',
  tada: '🎉',
  eyes: '👀',
  thumbsup: '👍',
  thumbsdown: '👎',
  fire: '🔥',
  bug: '🐛',
  sparkles: '✨',
  thinking: '🤔',
  wave: '👋'
}

export function findAnchorFile(
  anchor: FileAnchor,
  files: CommentableFileSummary[],
  revision: number
) {
  return files.find((f) =>
    anchor.targetFileId
      ? f.fileId === anchor.targetFileId
      : anchor.targetRevision === revision &&
        f.filename === anchor.targetFilename
  )
}

export function commentLink(pasteId: string, id: string) {
  return (
    '/v/' + encodeURIComponent(pasteId) + '?comment=' + id + '#comment-' + id
  )
}
