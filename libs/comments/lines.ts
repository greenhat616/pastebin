import { computeLineDiff, type DiffFile } from '@/libs/diff'
import type { CommentItem, LineRange } from './types'

export function lineLabel({ lineStart, lineEnd }: LineRange) {
  return 'L' + lineStart + (lineStart === lineEnd ? '' : '–L' + lineEnd)
}

export type LineThread = {
  id: string
  root?: CommentItem
  replies: CommentItem[]
  original: LineRange
  revision: number
  filename: string
  current?: LineRange
  file?: DiffFile
  snippet: string
}

// Match a whole contiguous block. A surviving first and last line alone
// cannot establish that the lines between them stayed intact.
export function mapLines(before: string, after: string) {
  const lines = new Map<number, number>()
  for (const row of computeLineDiff(before, after).rows) {
    if (row.type === 'ctx' && row.oldLine && row.newLine)
      lines.set(row.oldLine, row.newLine)
  }
  return ({ lineStart, lineEnd }: LineRange) => {
    const start = lines.get(lineStart)
    if (!start) return
    for (let i = lineStart + 1; i <= lineEnd; i++) {
      if (lines.get(i) !== start + i - lineStart) return
    }
    return { lineStart: start, lineEnd: start + lineEnd - lineStart }
  }
}

export function lineThreads(
  items: CommentItem[],
  files: DiffFile[],
  revision: number,
  history: { version: number; files: DiffFile[] }[]
) {
  const threads = new Map<string, LineThread>()
  const mappings = new Map<string, ReturnType<typeof mapLines>>()
  for (const item of items) {
    const { targetRevision, targetFileId, targetFilename, lineStart, lineEnd } =
      item
    if (
      !lineStart ||
      !lineEnd ||
      !targetFilename ||
      !targetRevision ||
      item.lineSide
    )
      continue
    const id = item.parentId ?? item.id
    let thread = threads.get(id)
    if (!thread) {
      const original = { lineStart, lineEnd }
      // Never attach legacy filename-only anchors to a recycled name.
      const file = files.find((f) =>
        targetFileId
          ? f.id === targetFileId
          : revision === targetRevision && f.filename === targetFilename
      )
      let current: LineRange | undefined
      if (file && targetRevision === revision) current = original
      else if (file && targetFileId) {
        const key = targetRevision + ':' + targetFileId
        let map = mappings.get(key)
        if (!map) {
          const old = history
            .find((r) => r.version === targetRevision)
            ?.files.find((f) => f.id === targetFileId)
          if (old) {
            map = mapLines(old.content, file.content)
            mappings.set(key, map)
          }
        }
        current = map?.(original)
      }
      thread = {
        id,
        replies: [],
        original,
        revision: targetRevision,
        filename: targetFilename,
        file,
        current,
        snippet: item.anchorSnippet ?? ''
      }
      threads.set(id, thread)
    }
    if (item.parentId) thread.replies.push(item)
    else thread.root = item
  }
  return threads
}
