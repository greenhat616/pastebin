/**
 * Zero-AST, O(N) lightweight code folding range scanner & long-file truncation helpers.
 * Supports bracket-delimited languages (TS/JS/JSON/CSS/Go/Rust/C-family/Java/PHP/etc.),
 * keyword-ended blocks (Lua/Ruby/Shell), indentation-based languages (Python/YAML/etc.),
 * consecutive import/include runs, and multi-line comment blocks.
 */

export type FoldRegionKind = 'bracket' | 'indent' | 'imports' | 'comment'

export type FoldRegion = {
  /** 1-indexed opening line that remains visible when folded */
  start: number
  /** 1-indexed closing line (inclusive); lines start+1..end are hidden when folded */
  end: number
  kind: FoldRegionKind
}

export const MULTI_FILE_TRUNCATE_THRESHOLD = 300
export const SINGLE_FILE_TRUNCATE_THRESHOLD = 500
export const LONG_FILE_PREVIEW_LINES = 120

/** Minimum number of hidden lines required for a foldable region to be worth folding. */
const MIN_HIDDEN_LINES = 2

const INDENT_ONLY_LANGS = new Set([
  'python',
  'py',
  'yaml',
  'yml',
  'toml',
  'ini',
  'coffeescript',
  'nim',
  'pug',
  'stylus',
  'haml',
  'makefile',
  'make',
  'dockerfile',
  'markdown',
  'md',
  'text',
  'plaintext',
  'txt'
])

const KEYWORD_BLOCK_LANGS = new Set([
  'lua',
  'ruby',
  'rb',
  'elixir',
  'ex',
  'sh',
  'bash',
  'zsh',
  'shell',
  'shellscript',
  'fish'
])

const HASH_COMMENT_LANGS = new Set([
  'python',
  'py',
  'yaml',
  'yml',
  'toml',
  'ini',
  'ruby',
  'rb',
  'sh',
  'bash',
  'zsh',
  'shell',
  'shellscript',
  'fish',
  'dockerfile',
  'makefile',
  'make',
  'perl',
  'r',
  'elixir',
  'ex',
  'nix'
])

const DASH_COMMENT_LANGS = new Set([
  'lua',
  'sql',
  'haskell',
  'hs',
  'elm',
  'ada'
])

const IMPORT_LINE_RE =
  /^\s*(?:import\s+|from\s+\S+\s+import\s+|export\s+.*\s+from\s+|use\s+\S+|#include\s+|using\s+\S+|require\s*\()/

const KEYWORD_CLOSER_RE = /^(?:end|fi|done|esac)\b/

const SINGLE_LINE_COMMENT_RE =
  /^\s*(?:\/\/|--|#(?!include\b|define\b|if\b|else\b|endif\b|pragma\b|region\b))/

function visualIndent(line: string): number {
  let width = 0
  for (let i = 0; i < line.length; i++) {
    const ch = line.charCodeAt(i)
    if (ch === 32) width += 1
    else if (ch === 9) width += 2
    else break
  }
  return width
}

function isBlank(line: string): boolean {
  return line.trim().length === 0
}

function scanImportsAndComments(lines: string[], out: Map<number, FoldRegion>) {
  const n = lines.length

  // 1. Multi-line /* ... */ block comments
  let blockStart = -1
  for (let i = 0; i < n; i++) {
    const trimmed = lines[i].trim()
    if (blockStart === -1) {
      if (trimmed.startsWith('/*') && !trimmed.includes('*/')) {
        blockStart = i + 1
      }
    } else if (trimmed.includes('*/')) {
      const end = i + 1
      if (end - blockStart >= MIN_HIDDEN_LINES && !out.has(blockStart)) {
        out.set(blockStart, { start: blockStart, end, kind: 'comment' })
      }
      blockStart = -1
    }
  }

  // 2. Consecutive import / include lines (>= 3 lines -> >= 2 hidden lines)
  let i = 0
  while (i < n) {
    if (IMPORT_LINE_RE.test(lines[i])) {
      const start = i + 1
      let lastImport = start
      let j = i + 1
      while (j < n && IMPORT_LINE_RE.test(lines[j])) {
        lastImport = j + 1
        j++
      }
      if (lastImport - start >= MIN_HIDDEN_LINES && !out.has(start)) {
        out.set(start, { start, end: lastImport, kind: 'imports' })
      }
      i = j
      continue
    }
    i++
  }

  // 3. Consecutive single-line comments at the same indentation (>= 3 lines)
  i = 0
  while (i < n) {
    if (SINGLE_LINE_COMMENT_RE.test(lines[i])) {
      const indent = visualIndent(lines[i])
      const start = i + 1
      let end = start
      let j = i + 1
      while (
        j < n &&
        SINGLE_LINE_COMMENT_RE.test(lines[j]) &&
        visualIndent(lines[j]) === indent
      ) {
        end = j + 1
        j++
      }
      if (end - start >= MIN_HIDDEN_LINES && !out.has(start)) {
        out.set(start, { start, end, kind: 'comment' })
      }
      i = j
      continue
    }
    i++
  }
}

function scanBrackets(
  lines: string[],
  lang: string,
  out: Map<number, FoldRegion>
) {
  const hashComment = HASH_COMMENT_LANGS.has(lang)
  const dashComment = DASH_COMMENT_LANGS.has(lang)
  const stack: Array<{ ch: '{' | '['; line: number }> = []
  let inBlockComment = false

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx]
    const lineNum = idx + 1
    let quote: string | null = null

    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      const next = line[i + 1]

      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false
          i++
        }
        continue
      }

      if (quote) {
        if (ch === '\\') {
          i++
        } else if (ch === quote) {
          quote = null
        }
        continue
      }

      if (ch === '/' && next === '/') break
      if (ch === '/' && next === '*') {
        inBlockComment = true
        i++
        continue
      }
      if (dashComment && ch === '-' && next === '-') break
      if (hashComment && ch === '#') break

      if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch
        continue
      }

      if (ch === '{' || ch === '[') {
        stack.push({ ch, line: lineNum })
      } else if (ch === '}' || ch === ']') {
        const expected = ch === '}' ? '{' : '['
        for (let s = stack.length - 1; s >= 0; s--) {
          if (stack[s].ch === expected) {
            const opener = stack[s]
            stack.length = s
            if (lineNum - opener.line >= MIN_HIDDEN_LINES) {
              const existing = out.get(opener.line)
              if (!existing || lineNum > existing.end) {
                out.set(opener.line, {
                  start: opener.line,
                  end: lineNum,
                  kind: 'bracket'
                })
              }
            }
            break
          }
        }
      }
    }
  }
}

function scanIndentation(
  lines: string[],
  includeKeywordCloser: boolean,
  out: Map<number, FoldRegion>
) {
  const n = lines.length
  const indents = new Int32Array(n)
  for (let i = 0; i < n; i++) {
    indents[i] = isBlank(lines[i]) ? -1 : visualIndent(lines[i])
  }

  for (let i = 0; i < n; i++) {
    const startIndent = indents[i]
    if (startIndent < 0) continue
    const startLine = i + 1
    if (out.has(startLine)) continue

    // Find next non-blank line
    let next = i + 1
    while (next < n && indents[next] < 0) next++
    if (next >= n || indents[next] <= startIndent) continue

    // Walk forward while lines are blank or strictly more indented
    let lastContent = next
    let j = next + 1
    while (j < n) {
      if (indents[j] < 0) {
        j++
        continue
      }
      if (indents[j] > startIndent) {
        lastContent = j
        j++
        continue
      }
      // Include matching closing keyword line (e.g. Lua/Ruby `end`, Shell `fi`/`done`)
      if (
        includeKeywordCloser &&
        indents[j] === startIndent &&
        KEYWORD_CLOSER_RE.test(lines[j].trim())
      ) {
        lastContent = j
      }
      break
    }

    const endLine = lastContent + 1
    if (endLine - startLine >= MIN_HIDDEN_LINES) {
      out.set(startLine, { start: startLine, end: endLine, kind: 'indent' })
    }
  }
}

/**
 * Scan code lines into non-overlapping-start foldable regions sorted by start line.
 * Pure, deterministic, zero AST dependencies.
 */
export function computeFoldRegions(
  lines: string[],
  syntax = 'text'
): FoldRegion[] {
  if (lines.length < MIN_HIDDEN_LINES + 1) return []

  const lang = syntax.toLowerCase().trim()
  const byStart = new Map<number, FoldRegion>()

  // Priority 1: bracket pairs (unless strictly indentation-only language)
  if (!INDENT_ONLY_LANGS.has(lang)) {
    scanBrackets(lines, lang, byStart)
  }

  // Priority 2: multi-line comments & consecutive import headers
  scanImportsAndComments(lines, byStart)

  // Priority 3: indentation regions for indentation-based / keyword-block languages,
  // or when no bracket regions were found in the file.
  if (
    INDENT_ONLY_LANGS.has(lang) ||
    KEYWORD_BLOCK_LANGS.has(lang) ||
    byStart.size === 0
  ) {
    scanIndentation(lines, KEYWORD_BLOCK_LANGS.has(lang), byStart)
  }

  return Array.from(byStart.values()).sort((a, b) => a.start - b.start)
}

/**
 * Return the initial visible line cap for long-file truncation (L3),
 * or `null` when the file should render in full.
 * Multi-file Gists truncate above 300 lines; single-file snippets above 500 lines.
 */
export function getLongFileTruncationLimit(
  lineCount: number,
  fileCount: number
): number | null {
  const threshold =
    fileCount > 1
      ? MULTI_FILE_TRUNCATE_THRESHOLD
      : SINGLE_FILE_TRUNCATE_THRESHOLD
  return lineCount > threshold ? LONG_FILE_PREVIEW_LINES : null
}

/**
 * Return the `start` line numbers of every region whose hidden body `(start+1..end]`
 * overlaps `[lineStart, lineEnd]`. Used to auto-expand enclosing folded blocks on deep-link.
 */
export function findEnclosingFoldStarts(
  regions: readonly FoldRegion[],
  lineStart: number,
  lineEnd = lineStart
): number[] {
  const lo = Math.min(lineStart, lineEnd)
  const hi = Math.max(lineStart, lineEnd)
  const enclosing: number[] = []
  for (const region of regions) {
    if (region.start + 1 <= hi && region.end >= lo) {
      enclosing.push(region.start)
    }
  }
  return enclosing
}
