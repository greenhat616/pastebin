export type DiffRowType = 'ctx' | 'add' | 'del'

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
