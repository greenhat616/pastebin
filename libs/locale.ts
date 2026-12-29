export const LOCALE_COOKIE_NAME = 'NEXT_LOCALE'
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

export const SUPPORTED_LOCALES = ['en', 'zh-CN'] as const
export type AppLocale = (typeof SUPPORTED_LOCALES)[number]
export const DEFAULT_LOCALE: AppLocale = 'en'

export function isSupportedLocale(value: unknown): value is AppLocale {
  return (
    typeof value === 'string' &&
    (SUPPORTED_LOCALES as readonly string[]).includes(value)
  )
}

export function normalizeLocale(
  value: string | null | undefined
): AppLocale | null {
  if (!value) return null
  const trimmed = value.trim()
  if (isSupportedLocale(trimmed)) return trimmed
  const lower = trimmed.toLowerCase()
  if (lower === 'zh' || lower.startsWith('zh-')) return 'zh-CN'
  if (lower === 'en' || lower.startsWith('en-')) return 'en'
  return null
}

/**
 * Parse an HTTP Accept-Language header (respecting q-values) and resolve the
 * best matching supported locale, falling back to DEFAULT_LOCALE ('en').
 */
export function resolveLocaleFromAcceptLanguage(
  acceptLanguage: string | null | undefined
): AppLocale {
  if (!acceptLanguage) return DEFAULT_LOCALE

  const candidates = acceptLanguage
    .split(',')
    .map((part, index) => {
      const [rawTag, ...params] = part.trim().split(';')
      const tag = rawTag?.trim()
      if (!tag) return null
      let q = 1
      for (const param of params) {
        const [k, v] = param.trim().split('=')
        if (k === 'q' && v !== undefined) {
          const parsed = Number.parseFloat(v)
          q = Number.isNaN(parsed) ? 0 : parsed
        }
      }
      return { tag, q, index }
    })
    .filter((entry): entry is { tag: string; q: number; index: number } =>
      Boolean(entry && entry.q > 0)
    )
    .sort((a, b) => b.q - a.q || a.index - b.index)

  for (const { tag } of candidates) {
    if (tag === '*') return DEFAULT_LOCALE
    const matched = normalizeLocale(tag)
    if (matched) return matched
  }

  return DEFAULT_LOCALE
}

export function resolveRequestLocale(options: {
  cookieLocale?: string | null
  acceptLanguage?: string | null
}): AppLocale {
  const fromCookie = normalizeLocale(options.cookieLocale)
  if (fromCookie) return fromCookie
  return resolveLocaleFromAcceptLanguage(options.acceptLanguage)
}

const LEGACY_LOCALE_PREFIX_RE = new RegExp(
  `^/(${SUPPORTED_LOCALES.join('|')})(?=/|$)`
)

export function matchLegacyLocalePrefix(
  pathname: string
): { locale: AppLocale; strippedPathname: string } | null {
  const match = LEGACY_LOCALE_PREFIX_RE.exec(pathname)
  if (!match) return null
  const locale = match[1] as AppLocale
  const rest = pathname.slice(match[0].length)
  return {
    locale,
    strippedPathname: rest || '/'
  }
}
