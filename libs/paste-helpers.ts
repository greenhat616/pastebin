export const MAX_EXCERPT_LENGTH = 120

/**
 * Extracts the first non-empty trimmed line from snippet content, truncated to
 * `maxLength` characters (default 120) for lightweight list rendering.
 */
export function computeExcerpt(
  content: string,
  maxLength: number = MAX_EXCERPT_LENGTH
): string | null {
  if (!content) return null
  const lines = content.split(/\r?\n/)
  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (trimmed.length > 0) {
      return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed
    }
  }
  return null
}

/**
 * Normalizes optional snippet title or description values.
 */
export function normalizeTitle(title?: string | null): string {
  return (title ?? '').trim()
}

export function normalizeDescription(
  description?: string | null
): string | null {
  const trimmed = (description ?? '').trim()
  return trimmed.length > 0 ? trimmed : null
}

/** One vote per file in the current snapshot, including repeated languages. */
export function languageStats(
  files: readonly { syntax: string }[],
  fallback: string
) {
  const stats = new Map<string, number>()
  for (const file of files) {
    const lang = file.syntax?.trim() || fallback.trim() || 'text'
    stats.set(lang, (stats.get(lang) ?? 0) + 1)
  }
  return Object.fromEntries(stats)
}
