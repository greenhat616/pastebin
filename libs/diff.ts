export type DiffRowType = 'ctx' | 'add' | 'del'

export const MAX_HIGHLIGHT_LINES = 2000

export type ShikiDiffToken = {
  content: string
  lightColor?: string
  darkColor?: string
  fontStyle?: number
}

export type FileDiffSyntaxTokens = {
  oldLines: ShikiDiffToken[][] | null
  newLines: ShikiDiffToken[][] | null
  fallback?: boolean
}

export type RevisionDiffTokensMap = Record<string, FileDiffSyntaxTokens>

export type InlineDiffSegment = {
  text: string
  changed: boolean
}

export type StyledDiffSlice = {
  text: string
  changed: boolean
  lightColor?: string
  darkColor?: string
  fontStyle?: number
}

export type SplitDiffRow = {
  left: DiffRow | null
  right: DiffRow | null
  leftSegments?: InlineDiffSegment[]
  rightSegments?: InlineDiffSegment[]
}

export type DiffRow = {
  type: DiffRowType
  oldLine: number | null
  newLine: number | null
  text: string
}

export type LineDiffResult = {
  rows: DiffRow[]
  added: number
  removed: number
}

const MAX_LCS_CELLS = 2_000_000

function splitLines(text: string): string[] {
  if (!text) return []
  return text.replace(/\r\n/g, '\n').split('\n')
}

/**
 * Pure-TypeScript LCS Unified Diff utility.
 * Trims common prefix/suffix first to keep the DP matrix compact, and falls
 * back to a linear replacement hunk when the remaining matrix exceeds safety bounds.
 */
export function computeLineDiff(
  oldText: string,
  newText: string
): LineDiffResult {
  const a = splitLines(oldText)
  const b = splitLines(newText)

  if (a.length === 0 && b.length === 0) {
    return { rows: [], added: 0, removed: 0 }
  }

  let prefix = 0
  const minLen = Math.min(a.length, b.length)
  while (prefix < minLen && a[prefix] === b[prefix]) {
    prefix++
  }

  let suffix = 0
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++
  }

  const rows: DiffRow[] = []
  let oldLn = 1
  let newLn = 1
  let added = 0
  let removed = 0

  for (let p = 0; p < prefix; p++) {
    rows.push({
      type: 'ctx',
      oldLine: oldLn++,
      newLine: newLn++,
      text: a[p]
    })
  }

  const aMid = a.slice(prefix, a.length - suffix)
  const bMid = b.slice(prefix, b.length - suffix)
  const m = aMid.length
  const n = bMid.length

  if (m === 0 && n > 0) {
    for (let j = 0; j < n; j++) {
      rows.push({
        type: 'add',
        oldLine: null,
        newLine: newLn++,
        text: bMid[j]
      })
      added++
    }
  } else if (n === 0 && m > 0) {
    for (let i = 0; i < m; i++) {
      rows.push({
        type: 'del',
        oldLine: oldLn++,
        newLine: null,
        text: aMid[i]
      })
      removed++
    }
  } else if (m > 0 && n > 0) {
    if (m * n <= MAX_LCS_CELLS) {
      const dp: Int32Array[] = Array.from(
        { length: m + 1 },
        () => new Int32Array(n + 1)
      )

      for (let i = m - 1; i >= 0; i--) {
        for (let j = n - 1; j >= 0; j--) {
          dp[i][j] =
            aMid[i] === bMid[j]
              ? dp[i + 1][j + 1] + 1
              : Math.max(dp[i + 1][j], dp[i][j + 1])
        }
      }

      let i = 0
      let j = 0
      while (i < m && j < n) {
        if (aMid[i] === bMid[j]) {
          rows.push({
            type: 'ctx',
            oldLine: oldLn++,
            newLine: newLn++,
            text: aMid[i]
          })
          i++
          j++
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
          rows.push({
            type: 'del',
            oldLine: oldLn++,
            newLine: null,
            text: aMid[i++]
          })
          removed++
        } else {
          rows.push({
            type: 'add',
            oldLine: null,
            newLine: newLn++,
            text: bMid[j++]
          })
          added++
        }
      }
      while (i < m) {
        rows.push({
          type: 'del',
          oldLine: oldLn++,
          newLine: null,
          text: aMid[i++]
        })
        removed++
      }
      while (j < n) {
        rows.push({
          type: 'add',
          oldLine: null,
          newLine: newLn++,
          text: bMid[j++]
        })
        added++
      }
    } else {
      for (let i = 0; i < m; i++) {
        rows.push({
          type: 'del',
          oldLine: oldLn++,
          newLine: null,
          text: aMid[i]
        })
        removed++
      }
      for (let j = 0; j < n; j++) {
        rows.push({
          type: 'add',
          oldLine: null,
          newLine: newLn++,
          text: bMid[j]
        })
        added++
      }
    }
  }

  for (let s = 0; s < suffix; s++) {
    const idx = a.length - suffix + s
    rows.push({
      type: 'ctx',
      oldLine: oldLn++,
      newLine: newLn++,
      text: a[idx]
    })
  }

  return { rows, added, removed }
}

export type FileDiffStatus =
  'added' | 'modified' | 'renamed' | 'deleted' | 'unchanged'

export type DiffFile = {
  id?: string
  filename: string
  syntax: string
  content: string
}

export type MatchedDiffFilePair = {
  key: string
  status: FileDiffStatus
  oldFile: DiffFile | null
  newFile: DiffFile | null
}

export type FileDiffEntry = {
  key: string
  status: FileDiffStatus
  oldFilename: string | null
  newFilename: string | null
  oldSyntax: string | null
  newSyntax: string | null
  diff: LineDiffResult
}

export function matchMultiFilePairs(
  before: DiffFile[],
  after: DiffFile[]
): MatchedDiffFilePair[] {
  const pairs: MatchedDiffFilePair[] = []
  function record(old?: DiffFile, next?: DiffFile) {
    const status: FileDiffStatus = !old
      ? 'added'
      : !next
        ? 'deleted'
        : old.filename !== next.filename
          ? 'renamed'
          : old.content !== next.content || old.syntax !== next.syntax
            ? 'modified'
            : 'unchanged'
    const id = next?.id ?? old?.id
    pairs.push({
      key: id ? 'id:' + id : 'name:' + (next?.filename ?? old?.filename),
      status,
      oldFile: old ?? null,
      newFile: next ?? null
    })
  }
  // Reserve all ID matches before trying a legacy filename, including name swaps.
  const remaining = new Set(before)
  const matches = after.map((file) => {
    const old = file.id ? before.find((f) => f.id === file.id) : undefined
    if (old) remaining.delete(old)
    return old
  })
  after.forEach((file, i) => {
    const old =
      matches[i] ??
      [...remaining].find(
        (f) => (!f.id || !file.id) && f.filename === file.filename
      )
    if (old) remaining.delete(old)
    record(old, file)
  })
  remaining.forEach((file) => record(file))
  return pairs
}

export function computeMultiFileDiff(before: DiffFile[], after: DiffFile[]) {
  const entries: FileDiffEntry[] = []
  let totalAdded = 0,
    totalRemoved = 0
  for (const pair of matchMultiFilePairs(before, after)) {
    const { oldFile: old, newFile: next } = pair
    const diff =
      old?.content === next?.content
        ? { rows: [], added: 0, removed: 0 }
        : computeLineDiff(old?.content ?? '', next?.content ?? '')
    totalAdded += diff.added
    totalRemoved += diff.removed
    entries.push({
      key: pair.key,
      status: pair.status,
      oldFilename: old?.filename ?? null,
      newFilename: next?.filename ?? null,
      oldSyntax: old?.syntax ?? null,
      newSyntax: next?.syntax ?? null,
      diff
    })
  }
  return { entries, totalAdded, totalRemoved }
}

const MAX_WORD_DIFF_CELLS = 20_000
const MAX_CHANGED_RATIO = 0.75

function tokenizeWords(line: string): string[] {
  return line.match(/\s+|[A-Za-z0-9_$]+|[^\sA-Za-z0-9_$]/g) ?? []
}

function coalesceSegments(segments: InlineDiffSegment[]): InlineDiffSegment[] {
  const merged: InlineDiffSegment[] = []
  for (const seg of segments) {
    if (!seg.text) continue
    const last = merged[merged.length - 1]
    if (last && last.changed === seg.changed) {
      last.text += seg.text
    } else {
      merged.push({ text: seg.text, changed: seg.changed })
    }
  }
  return merged
}

function nonWhitespaceChangedRatio(segments: InlineDiffSegment[]): number {
  let total = 0
  let changed = 0
  for (const seg of segments) {
    const count = seg.text.replace(/\s+/g, '').length
    total += count
    if (seg.changed) changed += count
  }
  return total === 0 ? 0 : changed / total
}

/**
 * Lightweight word-level intraline diff for a paired `del`/`add` line.
 * Returns coalesced changed/unchanged segments for both old and new lines.
 */
export function computeInlineWordDiff(
  oldLine: string,
  newLine: string
): {
  oldSegments: InlineDiffSegment[]
  newSegments: InlineDiffSegment[]
} {
  if (oldLine === newLine) {
    return {
      oldSegments: oldLine ? [{ text: oldLine, changed: false }] : [],
      newSegments: newLine ? [{ text: newLine, changed: false }] : []
    }
  }

  const a = tokenizeWords(oldLine)
  const b = tokenizeWords(newLine)

  let prefix = 0
  const minLen = Math.min(a.length, b.length)
  while (prefix < minLen && a[prefix] === b[prefix]) {
    prefix++
  }

  let suffix = 0
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++
  }

  const aMid = a.slice(prefix, a.length - suffix)
  const bMid = b.slice(prefix, b.length - suffix)
  const m = aMid.length
  const n = bMid.length

  if (m * n > MAX_WORD_DIFF_CELLS) {
    return {
      oldSegments: oldLine ? [{ text: oldLine, changed: false }] : [],
      newSegments: newLine ? [{ text: newLine, changed: false }] : []
    }
  }

  const oldRaw: InlineDiffSegment[] = []
  const newRaw: InlineDiffSegment[] = []

  for (let p = 0; p < prefix; p++) {
    oldRaw.push({ text: a[p], changed: false })
    newRaw.push({ text: b[p], changed: false })
  }

  if (m === 0) {
    for (let j = 0; j < n; j++) newRaw.push({ text: bMid[j], changed: true })
  } else if (n === 0) {
    for (let i = 0; i < m; i++) oldRaw.push({ text: aMid[i], changed: true })
  } else {
    const dp: Int32Array[] = Array.from(
      { length: m + 1 },
      () => new Int32Array(n + 1)
    )
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] =
          aMid[i] === bMid[j]
            ? dp[i + 1][j + 1] + 1
            : Math.max(dp[i + 1][j], dp[i][j + 1])
      }
    }

    let i = 0
    let j = 0
    while (i < m && j < n) {
      if (aMid[i] === bMid[j]) {
        oldRaw.push({ text: aMid[i], changed: false })
        newRaw.push({ text: bMid[j], changed: false })
        i++
        j++
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        oldRaw.push({ text: aMid[i++], changed: true })
      } else {
        newRaw.push({ text: bMid[j++], changed: true })
      }
    }
    while (i < m) oldRaw.push({ text: aMid[i++], changed: true })
    while (j < n) newRaw.push({ text: bMid[j++], changed: true })
  }

  for (let s = 0; s < suffix; s++) {
    const text = a[a.length - suffix + s]
    oldRaw.push({ text, changed: false })
    newRaw.push({ text, changed: false })
  }

  const oldSegments = coalesceSegments(oldRaw)
  const newSegments = coalesceSegments(newRaw)

  if (
    nonWhitespaceChangedRatio(oldSegments) > MAX_CHANGED_RATIO &&
    nonWhitespaceChangedRatio(newSegments) > MAX_CHANGED_RATIO
  ) {
    return {
      oldSegments: oldLine ? [{ text: oldLine, changed: false }] : [],
      newSegments: newLine ? [{ text: newLine, changed: false }] : []
    }
  }

  return { oldSegments, newSegments }
}

/**
 * Pairs adjacent `del` and `add` hunks for both Unified word-diff highlights
 * and Split side-by-side diff rendering.
 */
export function buildDiffDecorations(rows: DiffRow[]): {
  rowSegments: Map<number, InlineDiffSegment[]>
  splitRows: SplitDiffRow[]
} {
  const rowSegments = new Map<number, InlineDiffSegment[]>()
  const splitRows: SplitDiffRow[] = []

  let idx = 0
  while (idx < rows.length) {
    const row = rows[idx]
    if (row.type === 'ctx') {
      splitRows.push({ left: row, right: row })
      idx++
      continue
    }

    const delStart = idx
    while (idx < rows.length && rows[idx].type === 'del') {
      idx++
    }
    const delEnd = idx

    const addStart = idx
    while (idx < rows.length && rows[idx].type === 'add') {
      idx++
    }
    const addEnd = idx

    const delCount = delEnd - delStart
    const addCount = addEnd - addStart
    const pairCount = Math.max(delCount, addCount)

    for (let k = 0; k < pairCount; k++) {
      const left = k < delCount ? rows[delStart + k] : null
      const right = k < addCount ? rows[addStart + k] : null
      if (left && right) {
        const { oldSegments, newSegments } = computeInlineWordDiff(
          left.text,
          right.text
        )
        rowSegments.set(delStart + k, oldSegments)
        rowSegments.set(addStart + k, newSegments)
        splitRows.push({
          left,
          right,
          leftSegments: oldSegments,
          rightSegments: newSegments
        })
      } else {
        splitRows.push({ left, right })
      }
    }
  }

  return { rowSegments, splitRows }
}

/**
 * Intersects Shiki syntax tokens with intraline word-diff highlight segments
 * in O(T + S) time so syntax colors and word-level highlights layer cleanly.
 */
export function mergeTokensWithWordDiff(
  tokens: ShikiDiffToken[] | null | undefined,
  text: string,
  segments?: InlineDiffSegment[]
): StyledDiffSlice[] {
  if (!tokens || tokens.length === 0) {
    if (segments && segments.length > 0) {
      return segments.map((s) => ({ text: s.text, changed: s.changed }))
    }
    return text ? [{ text, changed: false }] : []
  }

  if (!segments || segments.length === 0 || !segments.some((s) => s.changed)) {
    return tokens.map((t) => ({
      text: t.content,
      changed: false,
      lightColor: t.lightColor,
      darkColor: t.darkColor,
      fontStyle: t.fontStyle
    }))
  }

  const tokenLen = tokens.reduce((sum, t) => sum + t.content.length, 0)
  const segLen = segments.reduce((sum, s) => sum + s.text.length, 0)
  if (tokenLen !== segLen) {
    return tokens.map((t) => ({
      text: t.content,
      changed: false,
      lightColor: t.lightColor,
      darkColor: t.darkColor,
      fontStyle: t.fontStyle
    }))
  }

  const slices: StyledDiffSlice[] = []
  let ti = 0
  let tOffset = 0
  let si = 0
  let sOffset = 0

  while (ti < tokens.length && si < segments.length) {
    const tok = tokens[ti]
    const seg = segments[si]
    const tokRemain = tok.content.length - tOffset
    const segRemain = seg.text.length - sOffset
    const take = Math.min(tokRemain, segRemain)

    if (take > 0) {
      slices.push({
        text: tok.content.slice(tOffset, tOffset + take),
        changed: seg.changed,
        lightColor: tok.lightColor,
        darkColor: tok.darkColor,
        fontStyle: tok.fontStyle
      })
    }

    tOffset += take
    sOffset += take
    if (tOffset >= tok.content.length) {
      ti++
      tOffset = 0
    }
    if (sOffset >= seg.text.length) {
      si++
      sOffset = 0
    }
  }

  return slices
}
